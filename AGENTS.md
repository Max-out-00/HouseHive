# AGENTS.md — HouseHive

Context for AI coding agents working in this repository. Read this before making changes.

## Project summary

HouseHive is a full-stack house rental platform. Hosts list properties with photos, renters browse and book date ranges, and hosts approve or reject booking requests. It is a portfolio project for SDE/DevOps/Cloud internship applications, so clarity, correctness and a clean deployment story matter more than feature count.

Live (current, free-tier): frontend on Vercel, backend and Postgres on Render. Target: AWS via Terraform (see "Infrastructure").

## Tech stack

- Frontend: React (Vite), React Router, Axios, Context API for auth state
- Backend: Node.js, Express 5, ES modules (`"type": "module"`)
- Database: PostgreSQL via `pg` (raw SQL, no ORM)
- Auth: JWT (`jsonwebtoken`), `bcrypt` for password hashing
- Image storage: Cloudinary via `multer` + `multer-storage-cloudinary`
- Infra: Docker, Terraform, AWS (ECS Fargate, RDS, S3, CloudFront)

## Repository layout

The repo root is the Vite React app. Do not move frontend files into `frontend/`; the owner chose to keep this layout.

```
HouseHive/
├── src/                      # React app
│   ├── api/axiosInstance.js  # Axios instance, attaches JWT from localStorage
│   ├── context/AuthContext.jsx
│   ├── components/           # Navbar, PropertyCard, ProtectedRoute
│   └── pages/                # Home, Listings, PropertyDetails, Login, Signup,
│                             # Dashboard, CreateListing
├── backend/
│   ├── server.js             # Entry point
│   ├── controllers/          # authController, userController, propertyController,
│   │                         # bookingController, encrpt.js (bcrypt helper)
│   ├── routes/               # userRoutes, propertyRoutes, bookingRoutes
│   ├── middleware/           # authMiddleware.js (verifyToken), upload.js (Cloudinary)
│   ├── db/pool.js            # pg Pool
│   └── schema.sql            # Source of truth for the DB schema
├── infra/                    # Terraform (in progress)
├── Dockerfile                # Frontend multi-stage build, nginx
├── nginx.conf
├── docker-compose.yml
└── vercel.json               # SPA rewrite rule
```

## Commands

```powershell
# Frontend (repo root)
npm install
npm run dev            # Vite dev server, usually :5173 or :5174
npm run build

# Backend
cd backend
npm install
node server.js         # no nodemon; restart manually after edits

# Database schema (Windows; psql is not on PATH)
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d house_rental_dev -f backend\schema.sql

# Docker
docker-compose up --build
```

The developer works on Windows with PowerShell. Give PowerShell-compatible commands. Use `Invoke-RestMethod` for API tests, not bash-style `curl -d`.

## Environment variables

Backend `.env` (never commit, never print values):

```
DB_USER, DB_HOST, DB_NAME, DB_PASSWORD, DB_PORT
PORT
JWT_SECRET
CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
```

`server.js` starts with `import 'dotenv/config'`. On Render and AWS these come from the platform's environment or Secrets Manager, not a file.

## Database schema

Five tables, defined in `backend/schema.sql`. Keep that file in sync with any live schema change.

- `users`: id, name, email (unique), password_hash, phone (NOT NULL), role (`renter` | `host` | `admin`, CHECK constraint, default `renter`), created_at
- `properties`: id, host_id (FK users), title, description, price NUMERIC(10,2), location, bedrooms, bathrooms, created_at
- `property_images`: id, property_id (FK), image_url (NOT NULL), is_primary
- `bookings`: id, property_id (FK), renter_id (FK), start_date, end_date, status (`pending` | `confirmed` | `cancelled`), created_at; CHECK end_date > start_date
- `reviews`: exists in schema, no routes yet

Foreign keys use `ON DELETE CASCADE`. Double-booking is prevented in `createBooking` with Postgres `OVERLAPS`, ignoring cancelled bookings.

## API routes

| Method | Path | Auth |
|---|---|---|
| POST | `/api/users/register` | no |
| POST | `/api/users/login` | no |
| GET | `/api/properties` | no |
| GET | `/api/properties/:id` | no |
| POST | `/api/properties` | JWT |
| POST | `/api/properties/:id/images` | JWT, host ownership checked |
| POST | `/api/bookings` | JWT |
| GET | `/api/bookings/renter/:renterId` | currently none (known gap) |
| GET | `/api/bookings/property/:propertyId` | currently none (known gap) |
| GET | `/api/bookings/host` | JWT |
| PATCH | `/api/bookings/:id/status` | JWT, host ownership checked |

## Conventions and rules

Backend:
- ES modules only. Relative imports need the `.js` extension.
- Use parameterized queries (`$1, $2`). Never build SQL by string concatenation.
- Identity comes from the verified token (`req.user.id`), never from the request body. This applies to `host_id` and `renter_id`.
- Never return `password_hash`. Use `RETURNING` with explicit columns on user inserts.
- Controllers return JSON in the shape `{ success, ... }` with correct status codes (400, 401, 403, 404, 409, 500). Always `return` after sending an early response.
- Register routes in `server.js` under `/api/<resource>`. Put specific static paths (e.g. `/host`) before dynamic `/:id` paths.
- Do not leave duplicate route definitions; Express uses the first match.

Frontend:
- Functional components and hooks. Handle loading, error and empty states explicitly.
- All API calls go through `src/api/axiosInstance.js`. Do not hardcode the API URL elsewhere.
- Auth state lives in `AuthContext` (`login`, `logout`, `user`). The token and user are stored in `localStorage` under `token` and `user`.
- Protect authenticated pages with `ProtectedRoute`.
- Match the existing CSS class vocabulary (`page`, `eyebrow`, `muted`, `button`, `booking-row`, `empty`, etc.) instead of inventing new styling systems.

## Known library pitfalls (already hit once)

- `pg` is CommonJS: `import pkg from 'pg'; const { Pool } = pkg;`
- `multer-storage-cloudinary` v4: default import is the constructor (`import CloudinaryStorage from 'multer-storage-cloudinary'`), and it must receive the whole module: `new CloudinaryStorage({ cloudinary, ... })` with `import cloudinary from 'cloudinary'` and `cloudinary.v2.config(...)`. Passing `cloudinary.v2` breaks it.
- Uploaded file URLs are on `file.secure_url`, not `file.path` or `file.filename`.
- `dotenv` v17 prints promotional "tip" lines on startup. This is normal, not malware.
- Vite dev port may be 5174 if 5173 is taken; keep CORS in sync with the actual frontend origin.
- Local disk is ephemeral on Render and Fargate. Never store uploads on disk.

## Infrastructure (in progress)

Target architecture, all in `ap-south-1`, provisioned with Terraform in `infra/`:

- CloudFront as the single entry point. Default behavior serves the React build from a private S3 bucket (Origin Access Control; 403/404 mapped to `/index.html` for SPA routing). The `/api/*` behavior forwards to the ALB with caching disabled and the `Authorization` header forwarded.
- ALB to ECS Fargate running the backend container (port 5000).
- RDS Postgres, reachable only from the ECS security group.
- Secrets Manager for `JWT_SECRET`, DB credentials and Cloudinary keys, injected as task environment variables.
- ECR for images; CI/CD via GitHub Actions is planned.

Status: `vpc.tf` and `rds.tf` written. `ecr.tf`, `ecs.tf`, `secrets.tf`, `s3-cloudfront.tf` still to do. Planned fix: split an ALB security group out and allow ECS port 5000 only from it.

Because the API will be served through CloudFront on the same origin, the frontend `baseURL` should become a relative `/api` once that lands, and CORS can be relaxed.

## Known gaps and open issues

- `GET /api/bookings/renter/:renterId` and `/property/:propertyId` have no auth or ownership check.
- Any logged-in user can create a listing; role is not enforced.
- No update/delete routes for properties or bookings; reviews have no routes; no search or filtering.
- No rate limiting or input validation beyond required-field checks.
- Dates are returned as ISO timestamps and display with a timezone shift; format on the frontend.
- `app.use('/uploads', express.static('uploads'))` in `server.js` is dead code since the Cloudinary migration.
- `.env` was committed in early git history. Rotate secrets if the repo is public and the values were ever real.
- Image upload to Cloudinary returned 500 ("Request aborted") on the Render deployment while working locally; root cause not yet confirmed.

## Working with the owner

The owner is a student building this to learn. Prefer small, verifiable steps, explain non-obvious changes in a sentence or two, and point out the root cause of a bug rather than only patching it. Ask before destructive actions (deleting files, rewriting git history, `terraform destroy`). Never commit or echo secrets.