import jwt from "jsonwebtoken";
import { CustomerModel } from "../models/customer.model.js";

async function optionalCustomer(req, res, next) {
  res.locals.customer = null;
  const token = req.cookies?.customerAccessToken;

  if (!token) {
    return next();
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      res.clearCookie("customerAccessToken");
      return next();
    }
    return next(error);
  }

  if (decoded.role !== "customer") {
    res.clearCookie("customerAccessToken");
    return next();
  }

  try {
    const customer = await CustomerModel.findById(decoded._id).select("-password");
    if (!customer) {
      res.clearCookie("customerAccessToken");
      return next();
    }
    req.customer = customer;
    res.locals.customer = customer;
    return next();
  } catch (error) {
    return next(error);
  }
}

async function requireCustomer(req, res, next) {
  const token = req.cookies?.customerAccessToken;
  const redirect = encodeURIComponent(req.originalUrl);

  if (!token) {
    return res.redirect(`/login?redirect=${redirect}`);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      res.clearCookie("customerAccessToken");
      return res.redirect(`/login?redirect=${redirect}`);
    }
    return next(error);
  }

  if (decoded.role !== "customer") {
    res.clearCookie("customerAccessToken");
    return res.redirect(`/login?redirect=${redirect}`);
  }

  try {
    const customer = await CustomerModel.findById(decoded._id).select("-password");
    if (!customer) {
      res.clearCookie("customerAccessToken");
      return res.redirect(`/login?redirect=${redirect}`);
    }
    req.customer = customer;
    res.locals.customer = customer;
    return next();
  } catch (error) {
    return next(error);
  }
}

export { optionalCustomer, requireCustomer };
