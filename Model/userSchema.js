// Model/userSchema.js
import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    googleId: { type: String },
    otp: { type: String },
    otpExpiry: { type: Date },
    stripeCustomerId: { type: String, default: null },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    status: { type: String, enum: ["active", "blocked"], default: "active" },
  },
  { timestamps: true },
);

export default mongoose.models.User || mongoose.model("User", userSchema);
