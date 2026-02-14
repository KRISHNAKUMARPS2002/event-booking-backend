// Routes/hotelRoute/hotelRoute.js

import express from "express";
import upload from "../../Middleware/upload.js";
import {
  createHotel,
  getAllHotels,
  getSingleHotel,
  updateHotel,
  deleteHotel,
} from "../../controller/hotelController.js";

const router = express.Router();

// CREATE
router.post("/add-hotel", upload.array("mediaFiles", 10), createHotel);

// READ ALL
router.get("/all-hotels", getAllHotels);

// READ SINGLE
router.get("/:id", getSingleHotel);

// UPDATE
router.put("/:id", upload.array("mediaFiles", 10), updateHotel);

// DELETE
router.delete("/delete/:id", deleteHotel);

export default router;
