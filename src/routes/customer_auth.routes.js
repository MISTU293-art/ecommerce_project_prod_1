import express from "express";
import {
  loginCustomer,
  logoutCustomer,
  registerCustomer,
  showCustomerLogin,
  showCustomerRegister,
} from "../controller/customer_auth.controller.js";
import { optionalCustomer } from "../middleware/customer_auth.middleware.js";

const router = express.Router();

router.get("/login", optionalCustomer, showCustomerLogin);
router.post("/login", loginCustomer);
router.get("/register", optionalCustomer, showCustomerRegister);
router.post("/register", registerCustomer);
router.post("/logout", logoutCustomer);

export default router;
