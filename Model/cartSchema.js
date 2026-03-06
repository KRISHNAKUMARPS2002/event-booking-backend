// models/cartModel.js
import mongoose from "mongoose";

const cartSchema = new mongoose.Schema(
  {
    userEmail: { type: String, required: true, unique: true },
    tickets: [
      {
        eventId: String,
        eventName: String,
        image: String,
        date: String,
        time: String,
        location: String,
        seatType: String,
        adults: Number,
        children: Number,
        pricePerTicket: Number,
        totalPrice: Number,
        quantity: { type: Number, default: 1 },
        ticketType: String,
        requiresHotel: { type: Boolean, default: false },
      },
    ],
    hotels: [
      {
        hotelId: String,
        name: String,
        image: String,
        location: String,
        roomId: String,
        roomName: String,
        price: Number,
        quantity: { type: Number, default: 1 },
        checkInDate: String,
      },
    ],
  },
  { timestamps: true },
);

export default mongoose.model("Cart", cartSchema);
