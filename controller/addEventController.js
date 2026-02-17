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

    // Validate and format seating categories
    parsedCategories = parsedCategories.map((cat) => {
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

      return {
        name: cat.name,
        price: Number(cat.price),
        purchasePrice: Number(cat.purchasePrice) || 0,
        ticketsAvailable: Number(cat.tickets),
        ticketPdfPath: null,
      };
    });

    const mediaFiles = [];
    let ticketPdf = null;
    let pdfTickets = [];
    let masterPdfUrl = null;

    /* ===============================
       HANDLE PDF UPLOAD & SPLITTING
    ================================ */
    if (ticketType === "pdf") {
      if (!req.files?.ticketPdf || req.files.ticketPdf.length === 0) {
        return res.status(400).json({
          success: false,
          message: "PDF ticket file is required when ticket type is 'pdf'",
        });
      }

      const pdfFile = req.files.ticketPdf[0];

      // 1. Upload Master PDF (Backup/Reference)
      const masterResult = await uploadBufferToCloudinary(
        pdfFile.buffer,
        "event_tickets/master",
      );
      masterPdfUrl = masterResult.secure_url;
      ticketPdf = masterResult.secure_url;

      // 2. Load PDF and Count Pages
      const pdfDoc = await PDFDocument.load(pdfFile.buffer);
      const pageCount = pdfDoc.getPageCount();

      console.log(`📄 Detected ${pageCount} pages in PDF. Splitting...`);

      // 3. Split PDF into Individual Pages and Upload
      for (let i = 0; i < pageCount; i++) {
        const subDoc = await PDFDocument.create();
        const [copiedPage] = await subDoc.copyPages(pdfDoc, [i]);
        subDoc.addPage(copiedPage);

        const pdfBytes = await subDoc.save();
        const pdfBuffer = Buffer.from(pdfBytes);

        // Upload single ticket page
        const uploadRes = await uploadBufferToCloudinary(
          pdfBuffer,
          "event_tickets/individual",
        );

        pdfTickets.push({
          url: uploadRes.secure_url,
          status: "available",
          pageNumber: i + 1,
        });
      }

      console.log(`✅ Split ${pageCount} tickets successfully.`);

      // 4. Auto-Update Inventory Based on PDF Pages
      if (parsedCategories.length > 0) {
        parsedCategories[0].ticketsAvailable = pageCount;
      }
    }

    /* ===============================
       HANDLE IMAGE UPLOADS
    ================================ */
    if (req.files?.mediaFiles) {
      for (const file of req.files.mediaFiles) {
        const result = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            { folder: "events" },
            (error, result) => (result ? resolve(result) : reject(error)),
          );
          streamifier.createReadStream(file.buffer).pipe(stream);
        });
        mediaFiles.push(result.secure_url);
      }
    }

    /* ===============================
       CREATE EVENT DOCUMENT
    ================================ */
    const event = new Event({
      eventName,
      location,
      date,
      time,
      eventCategory,
      description: description || "",
      isPopular: isPopularBoolean,
      ticketType,
      requiresHotel: requiresHotelBoolean,
      ticketPdf,
      masterPdfUrl,
      pdfTickets,
      seatingCategories: parsedCategories,
      mediaFiles,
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
    const { eventId, userEmail, hotelBookingId } = req.body;

    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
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
       HANDLE TICKET ASSIGNMENT
    ================================ */
    let ticketAttachment = null;
    let ticketPageNumber = null;

    if (event.ticketType === "pdf") {
      // Find the first available ticket
      const availableTicketIndex = event.pdfTickets.findIndex(
        (t) => t.status === "available",
      );

      if (availableTicketIndex === -1) {
        return res.status(400).json({
          success: false,
          message: "Sold Out: No PDF tickets available",
        });
      }

      // Mark as Sold
      event.pdfTickets[availableTicketIndex].status = "sold";
      ticketAttachment = event.pdfTickets[availableTicketIndex].url;
      ticketPageNumber = event.pdfTickets[availableTicketIndex].pageNumber;

      // Update the general counter for display
      if (
        event.seatingCategories.length > 0 &&
        event.seatingCategories[0].ticketsAvailable > 0
      ) {
        event.seatingCategories[0].ticketsAvailable -= 1;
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

        <p>
          Log in using your registered email address to view your ticket.
        </p>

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
          filename: `${event.eventName}-ticket-${ticketPageNumber}.pdf`,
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
    res.status(500).json({
      success: false,
      message: "Ticket booking failed",
    });
  }
};

/* ===============================
   GET SINGLE EVENT
================================ */
export const getSingleEvent = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    res.status(200).json({
      success: true,
      data: event,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/* ===============================
   GET ALL EVENTS
================================ */
export const getAllEvents = async (req, res) => {
  try {
    console.log("🔥 GET /all-events HIT");

    const events = await Event.find();
    console.log("📦 EVENTS FOUND:", events.length);

    res.status(200).json({
      success: true,
      data: events,
    });
  } catch (error) {
    console.error("❌ getAllEvents error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/* ===============================
   GET POPULAR EVENTS
================================ */
export const getPopularEvents = async (req, res) => {
  try {
    const filter = { isPopular: true };

    if (req.query.location?.trim()) {
      filter.location = req.query.location.trim();
    }

    const events = await Event.find(filter).limit(3);

    res.status(200).json({
      success: true,
      data: events,
    });
  } catch (error) {
    console.error("❌ getPopularEvents error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/* ===============================
   DELETE EVENT
================================ */
export const deleteEvent = async (req, res) => {
  try {
    const { id } = req.params;

    const event = await Event.findById(id);

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    // Delete Images
    if (event.mediaFiles && event.mediaFiles.length > 0) {
      for (const url of event.mediaFiles) {
        await deleteFileFromCloudinary(url, "image");
      }
    }

    // Delete Master PDF
    if (event.masterPdfUrl) {
      await deleteFileFromCloudinary(event.masterPdfUrl, "raw");
    }

    // Delete Individual Ticket PDFs
    if (event.pdfTickets && event.pdfTickets.length > 0) {
      for (const ticket of event.pdfTickets) {
        await deleteFileFromCloudinary(ticket.url, "raw");
      }
    }

    // Fallback: Delete legacy ticketPdf if it exists
    if (event.ticketPdf && event.ticketPdf !== event.masterPdfUrl) {
      await deleteFileFromCloudinary(event.ticketPdf, "raw");
    }

    // Delete from DB
    await Event.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Event and all associated files deleted successfully",
    });
  } catch (error) {
    console.error("Delete error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete event",
    });
  }
};

/* ===============================
   UPDATE EVENT
================================ */
export const updateEvent = async (req, res) => {
  try {
    const { id } = req.params;

    const existingEvent = await Event.findById(id);
    if (!existingEvent) {
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    let updates = { ...req.body };

    // Parse Data
    if (
      updates.seatingCategories &&
      typeof updates.seatingCategories === "string"
    ) {
      updates.seatingCategories = JSON.parse(updates.seatingCategories);
    }
    if (updates.isPopular) {
      updates.isPopular =
        updates.isPopular === "true" || updates.isPopular === true;
    }
    if (updates.requiresHotel) {
      updates.requiresHotel =
        updates.requiresHotel === "true" || updates.requiresHotel === true;
    }

    /* ===============================
       HANDLE SWITCHING FROM PDF TO ONLINE
    ================================ */
    if (updates.ticketType === "online" && existingEvent.masterPdfUrl) {
      // Delete all split PDFs
      if (existingEvent.pdfTickets && existingEvent.pdfTickets.length > 0) {
        for (const ticket of existingEvent.pdfTickets) {
          await deleteFileFromCloudinary(ticket.url, "raw");
        }
      }

      // Delete master PDF
      await deleteFileFromCloudinary(existingEvent.masterPdfUrl, "raw");

      // Clear PDF fields
      updates.ticketPdf = null;
      updates.masterPdfUrl = null;
      updates.pdfTickets = [];
    }

    /* ===============================
       HANDLE PDF REPLACEMENT
    ================================ */
    if (updates.ticketType === "pdf" && req.files?.ticketPdf?.length > 0) {
      // Delete old PDFs if they exist
      if (existingEvent.pdfTickets && existingEvent.pdfTickets.length > 0) {
        for (const ticket of existingEvent.pdfTickets) {
          await deleteFileFromCloudinary(ticket.url, "raw");
        }
      }

      if (existingEvent.masterPdfUrl) {
        await deleteFileFromCloudinary(existingEvent.masterPdfUrl, "raw");
      }

      // Upload and split new PDF
      const pdfFile = req.files.ticketPdf[0];

      // Upload Master
      const masterResult = await uploadBufferToCloudinary(
        pdfFile.buffer,
        "event_tickets/master",
      );
      updates.masterPdfUrl = masterResult.secure_url;
      updates.ticketPdf = masterResult.secure_url;

      // Split and upload individual pages
      const pdfDoc = await PDFDocument.load(pdfFile.buffer);
      const pageCount = pdfDoc.getPageCount();

      const pdfTickets = [];

      for (let i = 0; i < pageCount; i++) {
        const subDoc = await PDFDocument.create();
        const [copiedPage] = await subDoc.copyPages(pdfDoc, [i]);
        subDoc.addPage(copiedPage);

        const pdfBytes = await subDoc.save();
        const pdfBuffer = Buffer.from(pdfBytes);

        const uploadRes = await uploadBufferToCloudinary(
          pdfBuffer,
          "event_tickets/individual",
        );

        pdfTickets.push({
          url: uploadRes.secure_url,
          status: "available",
          pageNumber: i + 1,
        });
      }

      updates.pdfTickets = pdfTickets;

      // Auto-update inventory
      if (updates.seatingCategories && updates.seatingCategories.length > 0) {
        updates.seatingCategories[0].ticketsAvailable = pageCount;
      } else if (
        existingEvent.seatingCategories &&
        existingEvent.seatingCategories.length > 0
      ) {
        updates.seatingCategories = existingEvent.seatingCategories;
        updates.seatingCategories[0].ticketsAvailable = pageCount;
      }
    }

    /* ===============================
       HANDLE IMAGE REPLACEMENT
    ================================ */
    if (req.files?.mediaFiles?.length > 0) {
      if (existingEvent.mediaFiles && existingEvent.mediaFiles.length > 0) {
        for (const url of existingEvent.mediaFiles) {
          await deleteFileFromCloudinary(url, "image");
        }
      }

      const newMediaFiles = [];
      for (const file of req.files.mediaFiles) {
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
    res.status(500).json({
      success: false,
      message: "Failed to update event",
    });
  }
};
