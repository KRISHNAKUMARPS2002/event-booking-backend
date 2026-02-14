// controller/hotelController.js
import Hotel from "../Model/hotelSchema.js";
import cloudinary, { deleteFileFromCloudinary } from "../utils/cloudinary.js";
import streamifier from "streamifier";

// ============ CREATE HOTEL ============
export const createHotel = async (req, res) => {
  try {
    const { hotelName, location, description, hotelCategory, roomCategories } =
      req.body;

    // Validate required fields
    if (!hotelName || !location) {
      return res.status(400).json({
        success: false,
        message: "Hotel name and location are required",
      });
    }

    if (!roomCategories) {
      return res.status(400).json({
        success: false,
        message: "Room categories are required",
      });
    }

    const parsedRooms = JSON.parse(roomCategories);

    if (parsedRooms.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one room category is required",
      });
    }

    // Validate room categories
    parsedRooms.forEach((room) => {
      if (!room.name || !room.price || room.roomsAvailable === undefined) {
        throw new Error(
          "All room categories must have name, price, and quantity",
        );
      }
    });

    const mediaFiles = [];

    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        const result = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            { folder: "hotels" },
            (error, result) => (result ? resolve(result) : reject(error)),
          );
          streamifier.createReadStream(file.buffer).pipe(stream);
        });
        mediaFiles.push(result.secure_url);
      }
    }

    const newHotel = await Hotel.create({
      hotelName,
      location,
      description: description || "",
      hotelCategory: hotelCategory || "",
      roomCategories: parsedRooms,
      mediaFiles,
    });

    res.status(201).json({
      success: true,
      message: "Hotel created successfully",
      data: newHotel,
    });
  } catch (err) {
    console.error("HOTEL CREATE ERROR ❌", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// ============ GET ALL HOTELS ============
export const getAllHotels = async (req, res) => {
  try {
    const hotels = await Hotel.find().sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: hotels });
  } catch (err) {
    console.error("❌ getAllHotels error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

// ============ GET SINGLE HOTEL ============
export const getSingleHotel = async (req, res) => {
  try {
    const hotelId = req.params.id;

    if (!hotelId) {
      return res.status(400).json({
        success: false,
        message: "Hotel ID is required",
      });
    }

    const hotel = await Hotel.findById(hotelId);

    if (!hotel) {
      return res.status(404).json({
        success: false,
        message: "Hotel not found",
      });
    }

    res.status(200).json({
      success: true,
      data: hotel,
    });
  } catch (err) {
    console.error("❌ getSingleHotel error:", err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ============ UPDATE HOTEL ============
export const updateHotel = async (req, res) => {
  try {
    const { id } = req.params;
    const { hotelName, location, description, hotelCategory, roomCategories } =
      req.body;

    // Find existing hotel
    const existingHotel = await Hotel.findById(id);
    if (!existingHotel) {
      return res.status(404).json({
        success: false,
        message: "Hotel not found",
      });
    }

    let updates = {};

    // Update basic fields
    if (hotelName) updates.hotelName = hotelName;
    if (location) updates.location = location;
    if (description !== undefined) updates.description = description;
    if (hotelCategory) updates.hotelCategory = hotelCategory;

    // Parse and update room categories
    if (roomCategories) {
      const parsedRooms = JSON.parse(roomCategories);
      if (parsedRooms.length > 0) {
        updates.roomCategories = parsedRooms;
      }
    }

    if (req.files && req.files.length > 0) {
      // Delete old images from Cloudinary
      if (existingHotel.mediaFiles && existingHotel.mediaFiles.length > 0) {
        for (const url of existingHotel.mediaFiles) {
          await deleteFileFromCloudinary(url, "image");
        }
      }

      // Upload new images
      const newMediaFiles = [];
      for (const file of req.files) {
        const result = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            { folder: "hotels" },
            (error, result) => (result ? resolve(result) : reject(error)),
          );
          streamifier.createReadStream(file.buffer).pipe(stream);
        });
        newMediaFiles.push(result.secure_url);
      }
      updates.mediaFiles = newMediaFiles;
    }

    const updatedHotel = await Hotel.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    });

    res.status(200).json({
      success: true,
      message: "Hotel updated successfully",
      data: updatedHotel,
    });
  } catch (err) {
    console.error("❌ updateHotel error:", err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ============ DELETE HOTEL ============
export const deleteHotel = async (req, res) => {
  try {
    const { id } = req.params;

    // Find hotel first
    const hotel = await Hotel.findById(id);

    if (!hotel) {
      return res.status(404).json({
        success: false,
        message: "Hotel not found",
      });
    }

    // Delete all images from Cloudinary
    if (hotel.mediaFiles && hotel.mediaFiles.length > 0) {
      for (const url of hotel.mediaFiles) {
        await deleteFileFromCloudinary(url, "image");
      }
    }

    // Delete from database
    await Hotel.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Hotel and all associated files deleted successfully",
    });
  } catch (err) {
    console.error("❌ deleteHotel error:", err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};
