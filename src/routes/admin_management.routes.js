import express from 'express';
import {
    allAdmins,
    allOrders,
    allRefunds,
    allTransactions,
    createRefund,
    downloadAdminInvoice,
    updateOrderStatus,
    updateRefundStatus,
} from '../controller/admin_management.controller.js';
import { isLoggedIn } from '../middleware/isLoggedIn.middleware.js';
import { addBanner, handleBannerUploadError, listBanners, toggleBanner } from '../controller/banner.controller.js';
import { upload } from '../utils/multer_upload.js';
const router = express.Router();

// GET /admin/management/admins
router.get('/admins',isLoggedIn, allAdmins);
router.get('/orders', isLoggedIn, allOrders);
router.post('/orders/:orderId/status', isLoggedIn, updateOrderStatus);
router.get('/orders/:orderId/invoice', isLoggedIn, downloadAdminInvoice);
router.get('/refunds', isLoggedIn, allRefunds);
router.post('/refunds', isLoggedIn, createRefund);
router.post('/refunds/:refundId/status', isLoggedIn, updateRefundStatus);
router.get('/transactions', isLoggedIn, allTransactions);
router.get('/banners', isLoggedIn, listBanners);
router.post('/banners', isLoggedIn, (req, res, next) => {
    upload.single('banner_image')(req, res, (error) => {
        if (error) {
            return handleBannerUploadError(error, req, res, next);
        }
        return next();
    });
}, addBanner);
router.post('/banners/:id/toggle', isLoggedIn, toggleBanner);

export default router;