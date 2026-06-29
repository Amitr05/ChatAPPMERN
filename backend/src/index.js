//const express=require("express");
import express from "express"; 
//have to change type to module in json file
import mongoose from "mongoose";
import cors from "cors";
import "dotenv/config"
const app =express();

console.log("DB)URL=",process.env.DB_URL);
app.listen(3000, () => console.log("Server is up and running on port 3"));
