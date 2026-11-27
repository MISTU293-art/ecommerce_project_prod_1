import express from "express";
import {
  placeCheckoutOrder,
  showCheckout,
} from "../controller/order.controller.js";
import { requireCustomer } from "../middleware/customer_auth.middleware.js";

const router = express.Router();

router.get("/", requireCustomer, showCheckout);
router.post("/place", requireCustomer, placeCheckoutOrder);

export default router;
