import express from 'express'
import { loginUser } from '../controllers/authController.js'
import { registerUser } from '../controllers/userController.js'

const routes = express.Router();

routes.post('/register', registerUser)
routes.post('/login', loginUser)

export default routes;