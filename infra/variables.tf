variable "aws_region" {
  default = "ap-south-1"
}

variable "db_password" {
  sensitive = true
}

variable "jwt_token" {
  sensitive = true
}   

variable "cloudinary_cloud_name"{}
variable "cloudinary_api_key"{ 
  sensitive = true
}
variable "cloudinary_api_secret"{
  sensitive = true 
}