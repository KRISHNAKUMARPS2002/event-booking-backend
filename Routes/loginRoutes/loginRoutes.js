// Routes/loginRoutes/loginRoutes.js
import express from "express";
import { googleLogin, login } from "../../controller/loginController.js";

const router = express.Router();

// Standard Login
router.post("/login", login);

// Google Login
router.post("/google-login", googleLogin);

export default router;
