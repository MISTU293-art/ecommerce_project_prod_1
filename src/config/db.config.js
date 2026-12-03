import mongoose from "mongoose";

async function connectDb() {
  try {
    if (!process.env.MONGO_URI) {
      console.error("MONGO_URI is missing. Database connection was not started.");
      return false;
    }
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected");
    return true;
  } catch (err) {
    console.error("MongoDB connection error:", err);
    return false;
  }
}


export default connectDb;