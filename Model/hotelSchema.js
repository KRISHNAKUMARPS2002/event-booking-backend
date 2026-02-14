// Model/hotelSchema.js
import mongoose from "mongoose";

const roomCategorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  price: {
    type: Number,
    required: true,
  },
  roomsAvailable: {
    type: Number,
    required: true,
  },
});

const hotelSchema = new mongoose.Schema(
  {
    hotelName: {
      type: String,
      required: true,
      trim: true,
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    hotelCategory: {
      type: String,
      enum: ["3 Star", "4 Star", "5 Star", "Resort", "Villa"],
      default: "",
    },
    roomCategories: [roomCategorySchema],
    mediaFiles: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true },
);

export default mongoose.model("Hotel", hotelSchema);
