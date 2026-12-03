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
import {
  cancelCustomerOrder,
  downloadCustomerInvoice,
  requestCustomerRefund,
} from './controller/order.controller.js';
import { showCustomerAccount } from './controller/customer_account.controller.js';
import cartRoutes from './routes/cart.routes.js';
import checkoutRoutes from './routes/checkout.routes.js';
import { isLoggedIn } from "./middleware/isLoggedIn.middleware.js";
import { subscribeToOrderEvents } from "./utils/order_events.js";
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
app.post('/account/orders/:orderId/refund', requireCustomer, requestCustomerRefund);
app.get('/account/orders/:orderId/invoice', requireCustomer, downloadCustomerInvoice);
app.use('/cart', cartRoutes);
app.use('/checkout', checkoutRoutes);
app.use('/product',prodctRoute);

app.get('/admin/events/orders', isLoggedIn, (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write(": connected\n\n");

  const unsubscribe = subscribeToOrderEvents((event) => {
    if (!res.writableEnded) {
      res.write(`event: order\ndata: ${JSON.stringify(event)}\n\n`);
    }
  });
  const heartbeat = setInterval(() => {
    if (res.writableEnded) return;
    res.write(": heartbeat\n\n");
  }, 25000);
  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

app.get('/events/orders', requireCustomer, (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write(": connected\n\n");

  const customerId = String(req.customer._id);
  const unsubscribe = subscribeToOrderEvents((event) => {
    if (!res.writableEnded && String(event.customerId) === customerId) {
      res.write(`event: order\ndata: ${JSON.stringify(event)}\n\n`);
    }
  });
  const heartbeat = setInterval(() => {
    if (res.writableEnded) return;
    res.write(": heartbeat\n\n");
  }, 25000);
  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

app.use((req, res) => {
  return res.status(404).render("admin/error", {
    statusCode: 404,
    title: "Page not found",
    message: "The page or route you requested does not exist.",
    path: req.originalUrl,
  });
});

app.use((error, req, res, next) => {
  console.error("Unhandled Application Error:", error);
  if (res.headersSent) {
    return next(error);
  }
  return res.status(500).render("admin/error", {
    statusCode: 500,
    title: "Something went wrong",
    message: "An unexpected error occurred. Please try again.",
    path: req.originalUrl,
  });
});

export default app;