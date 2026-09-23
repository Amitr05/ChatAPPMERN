import mongoose from "mongoose";

const connectDB = async (uri) => {
  if (!uri) throw new Error("DB_URL is not set. Copy backend/.env.example to backend/.env");
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  console.log(`[db] connected: ${mongoose.connection.name}`);
};

export default connectDB;
