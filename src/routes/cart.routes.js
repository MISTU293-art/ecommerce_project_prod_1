import express from "express";
import {
  addToCart,
  removeFromCart,
  showCart,
  updateCartItem,
} from "../controller/cart.controller.js";
import { requireCustomer } from "../middleware/customer_auth.middleware.js";

const router = express.Router();

router.get("/", requireCustomer, showCart);
router.post("/add/:productId", requireCustomer, addToCart);
router.post("/update/:productId", requireCustomer, updateCartItem);
router.post("/remove/:productId", requireCustomer, removeFromCart);

export default router;
