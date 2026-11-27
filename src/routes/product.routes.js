import express from "express";
import { upload } from "../utils/multer_upload.js";
import {
  addProduct,
  allproducts,
  productProfile,
  publicProductDetails,
} from "../controller/product.controller.js";
import { redirectOrderToCheckout } from "../controller/order.controller.js";
import {
  optionalCustomer,
  requireCustomer,
} from "../middleware/customer_auth.middleware.js";
import { isLoggedIn } from "../middleware/isLoggedIn.middleware.js";

const router = express.Router();
// GET /product/add
router.get('/add', isLoggedIn, (req,res)=>{
    res.render("admin/product-add",{
        error:"",
        success:""
    })
});
// POST /product/add
router.post("/add", isLoggedIn, upload.single("main_image"), addProduct);
// GET /product/products
router.get('/products', isLoggedIn, allproducts);
// Public product page; ordering requires a customer account.
router.get("/view/:_id", optionalCustomer, publicProductDetails);
router.post("/order/:_id", requireCustomer, redirectOrderToCheckout);
// GET /product/details/:_id
router.get('/details/:_id', isLoggedIn, productProfile);
export default router;