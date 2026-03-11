// controller/addEventController.js
import Event from "../Model/addEventSchema.js";
import cloudinary, { deleteFileFromCloudinary } from "../utils/cloudinary.js";
import streamifier from "streamifier";
import nodemailer from "nodemailer";
import { PDFDocument } from "pdf-lib";

/* ===============================
   HELPER: Upload Buffer to Cloudinary
================================ */
const uploadBufferToCloudinary = (buffer, folder) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: "raw", folder: folder },
      (error, result) => (result ? resolve(result) : reject(error)),
    );
    streamifier.createReadStream(buffer).pipe(stream);
  });
};

/* ===============================
   HELPER: Split & Upload PDF for a Category
================================ */
const processCategoryPdf = async (pdfBuffer, eventName, categoryName) => {
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pageCount = pdfDoc.getPageCount();
  console.log(`📄 [${categoryName}] Detected ${pageCount} pages. Splitting...`);

  // Upload Master PDF
  const masterResult = await uploadBufferToCloudinary(
    pdfBuffer,
    `event_tickets/${eventName.trim()}/${categoryName.trim()}/master`,
  );

  // Split & Upload Individual Pages
  const pdfTickets = [];
  for (let p = 0; p < pageCount; p++) {
    const subDoc = await PDFDocument.create();
    const [copiedPage] = await subDoc.copyPages(pdfDoc, [p]);
    subDoc.addPage(copiedPage);

    const pdfBytes = await subDoc.save();
    const pdfBuffer = Buffer.from(pdfBytes);

    const uploadRes = await uploadBufferToCloudinary(
      pdfBuffer,
      `event_tickets/${eventName.trim()}/${categoryName.trim()}/ticket_${p + 1}`,
    );

    pdfTickets.push({
      url: uploadRes.secure_url,
      status: "available",
      pageNumber: p + 1,
    });
  }

  console.log(`✅ [${categoryName}] Split ${pageCount} tickets successfully.`);

  return {
    masterPdfUrl: masterResult.secure_url,
    pdfTickets,
    pageCount,
  };
};

/* ===============================
   CREATE EVENT CONTROLLER
================================ */
export const createEvent = async (req, res) => {
  try {
    const {
      eventName,
      location,
      date,
      time,
      eventCategory,
      description,
      bookingNote,
      isPopular,
      ticketType,
      seatingCategories,
      requiresHotel,
    } = req.body;

    if (!seatingCategories) {
      return res.status(400).json({
        success: false,
        message: "Seating categories are required",
      });
    }

    let parsedCategories = JSON.parse(seatingCategories || "[]");

    if (parsedCategories.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one seating category is required",
      });
    }

    // Parse boolean values
    const isPopularBoolean = isPopular === "true" || isPopular === true;
    const requiresHotelBoolean =
      requiresHotel === "true" || requiresHotel === true;

    /* ===============================
       PROCESS SEATING CATEGORIES
    ================================ */
    const processedCategories = [];

    for (let i = 0; i < parsedCategories.length; i++) {
      const cat = parsedCategories[i];

      if (
        !cat.name ||
        !cat.price ||
        cat.tickets === undefined ||
        cat.tickets === ""
      ) {
        throw new Error(
          "All seating categories must have name, price, and quantity",
        );
      }

      // Build base category object
      const categoryData = {
        name: cat.name,
        description: cat.description?.trim() || "",
        price: Number(cat.price),
        purchasePrice: Number(cat.purchasePrice) || 0,
        ticketsAvailable: Number(cat.tickets),
        isF1Mode: cat.isF1Mode === true || cat.isF1Mode === "true",
        masterPdfUrl: null,
        pdfTickets: [],
      };

      if (ticketType === "pdf") {
        const pdfFile = req.files?.find((f) => f.fieldname === `seatPdf_${i}`);

        if (!pdfFile) {
          throw new Error(`Missing PDF file for category: "${cat.name}"`);
        }

        const { masterPdfUrl, pdfTickets, pageCount } =
          await processCategoryPdf(pdfFile.buffer, eventName, cat.name);

        categoryData.masterPdfUrl = masterPdfUrl;
        categoryData.pdfTickets = pdfTickets;
        categoryData.ticketsAvailable = pageCount;
      }

      processedCategories.push(categoryData);
    }

    /* ===============================
       HANDLE IMAGE UPLOADS
    ================================ */
    const mediaFiles = [];
    const imageFiles =
      req.files?.filter((f) => f.fieldname === "mediaFiles") || [];

    for (const file of imageFiles) {
      const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: "events" },
          (error, result) => (result ? resolve(result) : reject(error)),
        );
        streamifier.createReadStream(file.buffer).pipe(stream);
      });
      mediaFiles.push(result.secure_url);
    }

    /* ===============================
   HANDLE STADIUM MAP UPLOAD
================================ */
    let stadiumMapUrl = null;
    const stadiumMapFile = req.files?.find((f) => f.fieldname === "stadiumMap");

    if (stadiumMapFile) {
      const mapResult = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: "event_maps" },
          (error, result) => (result ? resolve(result) : reject(error)),
        );
        streamifier.createReadStream(stadiumMapFile.buffer).pipe(stream);
      });

      stadiumMapUrl = mapResult.secure_url;
    }

    /* ===============================
       SAVE TO DB
    ================================ */
    const event = new Event({
      eventName,
      location,
      date,
      time,
      eventCategory,
      description: description || "",
      bookingNote: bookingNote || "",
      isPopular: isPopularBoolean,
      ticketType,
      requiresHotel: requiresHotelBoolean,
      seatingCategories: processedCategories,
      mediaFiles,
      stadiumMapUrl,
    });

    await event.save();

    res.status(201).json({
      success: true,
      message: "Event added successfully",
      data: event,
    });
  } catch (error) {
    console.error("Error creating event:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to add event",
    });
  }
};

/* ===============================
   BOOK TICKET CONTROLLER
================================ */
export const bookTicket = async (req, res) => {
  try {
    const { eventId, userEmail, hotelBookingId, categoryName } = req.body;

    const event = await Event.findById(eventId);
    if (!event) {
      return res
        .status(404)
        .json({ success: false, message: "Event not found" });
    }

    /* ===============================
       CHECK HOTEL REQUIREMENT
    ================================ */
    if (event.requiresHotel && !hotelBookingId) {
      return res.status(400).json({
        success: false,
        message: "This event requires a valid hotel booking to proceed.",
      });
    }

    /* ===============================
       FIND TARGET CATEGORY
    ================================ */
    const categoryIndex = categoryName
      ? event.seatingCategories.findIndex(
          (c) => c.name.toLowerCase() === categoryName.toLowerCase(),
        )
      : 0;

    if (categoryIndex === -1) {
      return res
        .status(404)
        .json({ success: false, message: "Category not found" });
    }

    const category = event.seatingCategories[categoryIndex];

    /* ===============================
       HANDLE TICKET ASSIGNMENT
    ================================ */
    let ticketAttachment = null;
    let ticketPageNumber = null;

    if (event.ticketType === "pdf") {
      const availableTicketIndex = category.pdfTickets.findIndex(
        (t) => t.status === "available",
      );

      if (availableTicketIndex === -1) {
        return res.status(400).json({
          success: false,
          message: `Sold Out: No PDF tickets available for "${category.name}"`,
        });
      }

      // Mark as sold
      event.seatingCategories[categoryIndex].pdfTickets[
        availableTicketIndex
      ].status = "sold";
      ticketAttachment =
        event.seatingCategories[categoryIndex].pdfTickets[availableTicketIndex]
          .url;
      ticketPageNumber =
        event.seatingCategories[categoryIndex].pdfTickets[availableTicketIndex]
          .pageNumber;

      // Decrement counter for this category
      if (event.seatingCategories[categoryIndex].ticketsAvailable > 0) {
        event.seatingCategories[categoryIndex].ticketsAvailable -= 1;
      }

      await event.save();
    }

    /* ===============================
       EMAIL SETUP & SENDING
    ================================ */
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    let mailOptions = {
      from: process.env.EMAIL_USER,
      to: userEmail,
      subject: `Ticket Confirmation: ${event.eventName}`,
      html: "",
    };

    /* ---------- ONLINE TICKET ---------- */
    if (event.ticketType === "online") {
      mailOptions.html = `
        <p>Dear Guest,</p>
        <p>Thank you for booking your ticket for <b>${event.eventName}</b>.</p>
        <p>
          This event uses an <b>online ticket system</b>.<br/>
          Please download the required application to access your ticket.
        </p>
        <p><b>XYZ Application</b></p>
        <p>Log in using your registered email address to view your ticket.</p>
        <p>Regards,<br/>Event Team</p>
      `;
    }

    /* ---------- PDF TICKET ---------- */
    if (event.ticketType === "pdf" && ticketAttachment) {
      mailOptions.subject = `Your Event Ticket – ${event.eventName}`;
      mailOptions.html = `
        <p>Dear Guest,</p>
        <p>Thank you for booking your ticket for <b>${event.eventName}</b>.</p>
        <p>
          Your ticket is attached to this email.
          Please carry a printed copy or show the PDF at the entry gate.
        </p>
        <p><b>Ticket Details:</b></p>
        <ul>
          <li><b>Event:</b> ${event.eventName}</li>
          <li><b>Category:</b> ${category.name}</li>
          <li><b>Date:</b> ${event.date}</li>
          <li><b>Time:</b> ${event.time}</li>
          <li><b>Location:</b> ${event.location}</li>
          <li><b>Ticket #:</b> ${ticketPageNumber}</li>
        </ul>
        <p>Enjoy the event!</p>
        <p>Regards,<br/>Event Team</p>
      `;

      mailOptions.attachments = [
        {
          filename: `${event.eventName}-${category.name}-ticket-${ticketPageNumber}.pdf`,
          path: ticketAttachment,
        },
      ];
    }

    await transporter.sendMail(mailOptions);

    res.json({
      success: true,
      message: "Ticket booked and email sent successfully",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Ticket booking failed" });
  }
};

//  GET SINGLE EVENT
export const getSingleEvent = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);

    if (!event) {
      return res
        .status(404)
        .json({ success: false, message: "Event not found" });
    }

    res.status(200).json({ success: true, data: event });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET ALL EVENTS
export const getAllEvents = async (req, res) => {
  try {
    console.log("🔥 GET /all-events HIT");
    const events = await Event.find();
    console.log("📦 EVENTS FOUND:", events.length);
    res.status(200).json({ success: true, data: events });
  } catch (error) {
    console.error("❌ getAllEvents error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET POPULAR EVENTS
export const getPopularEvents = async (req, res) => {
  try {
    const filter = { isPopular: true };

    if (req.query.location?.trim()) {
      filter.location = req.query.location.trim();
    }

    const events = await Event.find(filter).sort({ createdAt: -1 });

    res.status(200).json({ success: true, data: events });
  } catch (error) {
    console.error("❌ getPopularEvents error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE EVENT
export const deleteEvent = async (req, res) => {
  try {
    const { id } = req.params;

    const event = await Event.findById(id);
    if (!event) {
      return res
        .status(404)
        .json({ success: false, message: "Event not found" });
    }

    // Delete Images
    if (event.mediaFiles?.length > 0) {
      for (const url of event.mediaFiles) {
        await deleteFileFromCloudinary(url, "image");
      }
    }

    // Delete per-category Master PDFs & split tickets
    for (const category of event.seatingCategories) {
      if (category.masterPdfUrl) {
        await deleteFileFromCloudinary(category.masterPdfUrl, "raw");
      }
      if (category.pdfTickets?.length > 0) {
        for (const ticket of category.pdfTickets) {
          await deleteFileFromCloudinary(ticket.url, "raw");
        }
      }
    }

    if (event.stadiumMapUrl) {
      await deleteFileFromCloudinary(event.stadiumMapUrl, "image");
    }

    await Event.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Event and all associated files deleted successfully",
    });
  } catch (error) {
    console.error("Delete error:", error);
    res.status(500).json({ success: false, message: "Failed to delete event" });
  }
};

// UPDATE EVENT
export const updateEvent = async (req, res) => {
  try {
    const { id } = req.params;

    const existingEvent = await Event.findById(id);
    if (!existingEvent) {
      return res
        .status(404)
        .json({ success: false, message: "Event not found" });
    }

    let updates = { ...req.body };

    // Parse fields
    if (
      updates.seatingCategories &&
      typeof updates.seatingCategories === "string"
    ) {
      updates.seatingCategories = JSON.parse(updates.seatingCategories);
    }
    if (updates.seatingCategories?.length > 0) {
      updates.seatingCategories = updates.seatingCategories.map((cat) => ({
        ...cat,
        isF1Mode: cat.isF1Mode === true || cat.isF1Mode === "true",
      }));
    }
    if (updates.isPopular !== undefined) {
      updates.isPopular =
        updates.isPopular === "true" || updates.isPopular === true;
    }
    if (updates.requiresHotel !== undefined) {
      updates.requiresHotel =
        updates.requiresHotel === "true" || updates.requiresHotel === true;
    }

    //  HANDLE SWITCHING FROM PDF TO ONLINE Delete all per-category PDFs
    if (updates.ticketType === "online" && existingEvent.ticketType === "pdf") {
      for (const category of existingEvent.seatingCategories) {
        if (category.masterPdfUrl) {
          await deleteFileFromCloudinary(category.masterPdfUrl, "raw");
        }
        for (const ticket of category.pdfTickets || []) {
          await deleteFileFromCloudinary(ticket.url, "raw");
        }
      }

      // Clear PDF fields on all categories in the update
      if (updates.seatingCategories) {
        updates.seatingCategories = updates.seatingCategories.map((cat) => ({
          ...cat,
          masterPdfUrl: null,
          pdfTickets: [],
        }));
      }
    }

    // HANDLE PER-CATEGORY PDF REPLACEMENT
    if (updates.ticketType === "pdf" && req.files?.length > 0) {
      const targetCategories =
        updates.seatingCategories || existingEvent.seatingCategories;

      for (let i = 0; i < targetCategories.length; i++) {
        const pdfFile = req.files.find((f) => f.fieldname === `seatPdf_${i}`);
        if (!pdfFile) continue;

        const cat = targetCategories[i];

        // Delete old PDFs for this category
        const existingCat = existingEvent.seatingCategories[i];
        if (existingCat) {
          if (existingCat.masterPdfUrl) {
            await deleteFileFromCloudinary(existingCat.masterPdfUrl, "raw");
          }
          for (const ticket of existingCat.pdfTickets || []) {
            await deleteFileFromCloudinary(ticket.url, "raw");
          }
        }

        // Upload new PDF for this category
        const { masterPdfUrl, pdfTickets, pageCount } =
          await processCategoryPdf(
            pdfFile.buffer,
            updates.eventName || existingEvent.eventName,
            cat.name,
          );

        targetCategories[i] = {
          ...cat,
          masterPdfUrl,
          pdfTickets,
          ticketsAvailable: pageCount,
        };
      }

      updates.seatingCategories = targetCategories;
    }

    //   HANDLE IMAGE REPLACEMENT
    const newImageFiles =
      req.files?.filter((f) => f.fieldname === "mediaFiles") || [];
    if (newImageFiles.length > 0) {
      if (existingEvent.mediaFiles?.length > 0) {
        for (const url of existingEvent.mediaFiles) {
          await deleteFileFromCloudinary(url, "image");
        }
      }

      const newMediaFiles = [];
      for (const file of newImageFiles) {
        const result = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            { folder: "events" },
            (error, result) => (result ? resolve(result) : reject(error)),
          );
          streamifier.createReadStream(file.buffer).pipe(stream);
        });
        newMediaFiles.push(result.secure_url);
      }
      updates.mediaFiles = newMediaFiles;
    }

    /* ===============================
   HANDLE STADIUM MAP REPLACEMENT
================================ */
    const stadiumMapFile = req.files?.find((f) => f.fieldname === "stadiumMap");

    if (stadiumMapFile) {
      if (existingEvent.stadiumMapUrl) {
        await deleteFileFromCloudinary(existingEvent.stadiumMapUrl, "image");
      }

      const mapResult = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: "event_maps" },
          (error, result) => (result ? resolve(result) : reject(error)),
        );
        streamifier.createReadStream(stadiumMapFile.buffer).pipe(stream);
      });

      updates.stadiumMapUrl = mapResult.secure_url;
    }

    const updatedEvent = await Event.findByIdAndUpdate(id, updates, {
      new: true,
    });

    res.status(200).json({
      success: true,
      data: updatedEvent,
      message: "Event updated successfully",
    });
  } catch (error) {
    console.error("Update error:", error);
    res.status(500).json({ success: false, message: "Failed to update event" });
  }
};

// DELETE SINGLE PDF TICKET
export const deleteSinglePdfTicket = async (req, res) => {
  try {
    const { eventId, categoryId, ticketId } = req.params;

    const event = await Event.findById(eventId);
    if (!event)
      return res
        .status(404)
        .json({ success: false, message: "Event not found" });

    const category = event.seatingCategories.id(categoryId);
    if (!category)
      return res
        .status(404)
        .json({ success: false, message: "Category not found" });

    const ticketIndex = category.pdfTickets.findIndex(
      (t) => t._id.toString() === ticketId,
    );
    if (ticketIndex === -1)
      return res
        .status(404)
        .json({ success: false, message: "Ticket not found" });

    const ticket = category.pdfTickets[ticketIndex];

    if (ticket.url) {
      await deleteFileFromCloudinary(ticket.url, "raw");
    }

    category.pdfTickets.splice(ticketIndex, 1);

    if (ticket.status === "available") {
      category.ticketsAvailable = Math.max(0, category.ticketsAvailable - 1);
    } else {
      const newAvailableCount = category.pdfTickets.filter(
        (t) => t.status === "available",
      ).length;
      category.ticketsAvailable = newAvailableCount;
    }

    await event.save();

    res.status(200).json({
      success: true,
      message: "Single ticket deleted successfully",
      data: {
        ticketsAvailable: category.ticketsAvailable,
        pdfTickets: category.pdfTickets,
      },
    });
  } catch (error) {
    console.error("Delete ticket error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
