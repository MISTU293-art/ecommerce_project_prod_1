import { AdminModel } from "../models/admin.model.js";
import jwt from "jsonwebtoken";

async function isLoggedIn(req, res, next) {
    const token = req.cookies?.accessToken;
    if (!token) {
        return res.redirect("/admin/login");
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
    } catch (error) {
        if (error instanceof jwt.JsonWebTokenError) {
            res.clearCookie("accessToken", { path: "/" });
            return res.redirect("/admin/login");
        }
        return next(error);
    }

    try {
        const user = await AdminModel.findById(decoded._id)
            .select("-password -accessToken -refreshToken");

        if (!user || user.isActive !== "active") {
            res.clearCookie("accessToken", { path: "/" });
            return res.redirect("/admin/login");
        }

        req.user = user;
        res.locals.admin = user;
        res.locals.User = user;
        return next();
    } catch (error) {
        return next(error);
    }
}

export { isLoggedIn };