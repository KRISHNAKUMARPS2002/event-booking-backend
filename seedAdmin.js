// seedAdmin.js
import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "./Model/userSchema.js";
import { connectDB } from "./dbconnection/db.js";

const createAdmin = async () => {
  try {
    await connectDB();

    const existingAdmin = await User.findOne({
      email: "admin@eventbooking.com",
    });
    if (existingAdmin) {
      console.log("⚠️ Admin user already exists!");
      process.exit();
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash("admin123", salt);

    const newAdmin = new User({
      name: "Super Admin",
      email: "admin@eventbooking.com",
      password: hashedPassword,
      role: "admin",
    });

    await newAdmin.save();
    console.log("✅ Admin user created successfully!");
    console.log("📧 Email: admin@eventbooking.com");
    console.log("🔑 Password: admin123");

    process.exit();
  } catch (error) {
    console.error("❌ Error creating admin:", error);
    process.exit(1);
  }
};

createAdmin();
