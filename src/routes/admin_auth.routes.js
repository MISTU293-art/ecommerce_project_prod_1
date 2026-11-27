import express from 'express';
import { Router } from 'express';
const router = express.Router();
import { isLoggedIn } from '../middleware/isLoggedIn.middleware.js';
import { RegisterAdmin, loginAdmin,logout,verifyOtp } from '../controller/admin_auth.controller.js';
import { getDashboard } from '../controller/admin_management.controller.js';
// GET /admin/login
router.get('/login', (req, res) => {
    res.render("admin/login", {
        success: "",
        error: ""
    })
})
// POST /admin/login
router.post("/login", loginAdmin);
// Register post
router.post("/register",isLoggedIn, RegisterAdmin);
// POST /admin/verify-otp
router.post("/verify-otp",verifyOtp);
// GET /admin/dashboard
router.get('/dashboard', isLoggedIn, getDashboard);
// GET /admin/logout
router.get('/logout',logout)
export default router