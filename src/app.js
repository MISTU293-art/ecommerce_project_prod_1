import dotenv from 'dotenv';
import express from 'express';
import morgan from 'morgan';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import connectDb from './config/db.config.js';
import { getProducts, getProductsByCategory } from './controller/home_page.controller.js';
import adminAuthRoutes from './routes/admin_auth.routes.js';
import adminManagemntRoute from './routes/admin_management.routes.js';
import prodctRoute from './routes/product.routes.js';
import customerAuthRoutes from './routes/customer_auth.routes.js';
import { optionalCustomer, requireCustomer } from './middleware/customer_auth.middleware.js';
import { cancelCustomerOrder } from './controller/order.controller.js';
import { showCustomerAccount } from './controller/customer_account.controller.js';
import cartRoutes from './routes/cart.routes.js';
import checkoutRoutes from './routes/checkout.routes.js';
// Configure dotenv
dotenv.config({
    path: ".env"
});

// Fix for __dirname in ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Middleware
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(cookieParser());
app.use(morgan("dev"));
app.use(cors({ origin: "*" }));

/** EJS Setup */
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Serve static files from the public folder
app.use('/public', express.static(path.join(__dirname, 'views', 'public')));
app.use(express.static(path.join(__dirname, 'public')));
// db connection
connectDb()
/** Home Page */
app.get('/', optionalCustomer, getProducts);
app.use((req, res, next) => {
  res.locals.currentPath = req.originalUrl;
  next();
});
app.get('/category/:slug', optionalCustomer, getProductsByCategory);
/** Admin Auth Router */
app.use('/admin',adminAuthRoutes);
app.use("/admin/management",adminManagemntRoute);
app.use("/", customerAuthRoutes);
app.get('/account', requireCustomer, showCustomerAccount);
app.post('/account/orders/:orderId/cancel', requireCustomer, cancelCustomerOrder);
app.use('/cart', cartRoutes);
app.use('/checkout', checkoutRoutes);
app.use('/product',prodctRoute);
export default app;