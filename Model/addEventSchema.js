// Model/addEventSchema.js
import mongoose from "mongoose";

//  PDF TICKET SCHEMA
const pdfTicketSchema = new mongoose.Schema({
  url: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: ["available", "sold"],
    default: "available",
  },
  pageNumber: {
    type: Number,
  },
});

// SEATING CATEGORY SCHEMA
const seatingCategorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    default: "",
    trim: true,
  },
  price: {
    type: Number,
    required: true,
  },
  purchasePrice: {
    type: Number,
    default: 0,
  },
  ticketsAvailable: {
    type: Number,
    required: true,
  },

  masterPdfUrl: {
    type: String,
    default: null,
  },
  pdfTickets: {
    type: [pdfTicketSchema],
    default: [],
  },
  isF1Mode: {
    type: Boolean,
    default: false,
  },
});

// EVENT SCHEMA
const eventSchema = new mongoose.Schema(
  {
    eventName: {
      type: String,
      required: true,
    },
    location: {
      type: String,
      required: true,
    },
    date: {
      type: String,
      required: true,
    },
    time: {
      type: String,
      required: true,
    },
    eventCategory: {
      type: String,
      enum: ["Music", "Festivals", "Sports", "Art"],
      required: true,
    },
    description: {
      type: String,
      default: "",
    },
    bookingNote: {
      type: String,
      default: "",
      trim: true,
    },
    stadiumMapUrl: {
      type: String,
      default: null,
    },
    isPopular: {
      type: Boolean,
      default: false,
    },
    ticketType: {
      type: String,
      enum: ["online", "pdf"],
      required: true,
    },
    requiresHotel: {
      type: Boolean,
      default: false,
    },
    mediaFiles: [
      {
        type: String,
      },
    ],

    seatingCategories: {
      type: [seatingCategorySchema],
      required: true,
      validate: {
        validator: function (arr) {
          return arr.length > 0;
        },
        message: "At least one seating category is required",
      },
    },
  },
  { timestamps: true },
);

export default mongoose.model("Event", eventSchema);
