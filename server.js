
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
require("dotenv").config();

const authRoutes = require("./routes/authRoutes");
const onboardingRoutes = require("./routes/onboardingRoutes");
const lessonRoutes = require("./routes/lessonRoutes");
const childRoutes = require("./routes/childRoutes");
const learningRoutes = require("./routes/learningRoutes");
const testRoutes = require("./routes/testRoutes");


const app = express();

app.use(cors());
app.use(express.json());

// Home route
app.get("/", (req, res) => {
  res.json({ message: "BrailleSense backend is running!" });
});

// Authentication routes
app.use("/api/auth", authRoutes);
app.use("/api/auth", onboardingRoutes);
app.use("/api/children", childRoutes);
app.use("/api/children", learningRoutes);
app.use("/api/lessons", lessonRoutes);
app.use("/api/tests", testRoutes);

// Start server
async function startServer() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    console.log("MongoDB connected to BrailleSense database");

    app.listen(process.env.PORT || 5000, "0.0.0.0", () => {
      console.log(
        `Server running on port ${process.env.PORT || 5000}`
      );
    });
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
}

startServer();
