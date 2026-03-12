import OpenAI from "openai";
import sql from "../configs/db.js";
import { clerkClient } from "@clerk/express";
import axios from "axios";
import {v2 as cloudinary} from 'cloudinary';
import fs from "fs";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const pdf = require("pdf-parse-new");

const AI = new OpenAI({
    apiKey: process.env.GEMINI_API_KEY,
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/"
});

export const generateArticle = async (req, res) => {
  try {
    const { userId } = req.auth();
    const { prompt, length } = req.body;
    const plan = req.plan;
    const free_usage = req.free_usage;

    // 🔒 Free plan limit
    if (plan !== "premium" && free_usage >= 10) {
      return res.json({
        success: false,
        message: "Limit reached. Upgrade to continue.",
      });
    }

    // 🎯 Map length → tokens + word target
    let maxTokens;
    let wordTarget;

    if (length === 800) {
      maxTokens = 1100;      // ~700–800 words
      wordTarget = 700;
    } 
    else if (length === 1200) {
      maxTokens = 1700;      // ~1000–1200 words
      wordTarget = 1100;
    } 
    else {
      maxTokens = 2200;      // ~1300–1500 words
      wordTarget = 1400;
    }

    // 🧠 Improved Prompt (forces proper ending)
    const improvedPrompt = `
Write a well-structured, detailed article on:

"${prompt}"

Requirements:
- Minimum ${wordTarget} words
- Clear and engaging introduction
- Multiple detailed sections with proper headings
- Practical insights and examples where relevant
- A proper conclusion
- End with a strong final summary paragraph
- Do NOT stop mid sentence
- If you are approaching the token limit, prioritize completing the conclusion properly.
`;

    // 🤖 AI Call
    const response = await AI.chat.completions.create({
      model: "gemini-3-flash-preview",
      messages: [
        {
          role: "user",
          content: improvedPrompt,
        },
      ],
      temperature: 0.7,
      max_tokens: maxTokens,
    });

    const content = response.choices[0].message.content;

    // 💾 Save to DB
    await sql`
      INSERT INTO creations (user_id, prompt, content, type)
      VALUES (${userId}, ${prompt}, ${content}, 'article')
    `;

    // 📊 Update free usage
    if (plan !== "premium") {
      await clerkClient.users.updateUserMetadata(userId, {
        privateMetadata: {
          free_usage: free_usage + 1,
        },
      });
    }

    res.json({ success: true, content });

  } catch (error) {
    console.log(error.message);
    res.json({ success: false, message: error.message });
  }
};

export const generateBlogTitle = async (req, res) => {
  try {
    const { userId } = req.auth();
    const { keyword, category } = req.body;
    const plan = req.plan;
    const free_usage = req.free_usage;

    if (plan !== "premium" && free_usage >= 10) {
      return res.json({
        success: false,
        message: "Limit reached. Upgrade to continue.",
      });
    }

    const improvedPrompt = `
Generate 10 SEO-friendly blog titles.

Keyword: "${keyword}"
Category: "${category}"

Format strictly as:

1. Title here
2. Title here
3. Title here
4. Title here
5. Title here
6. Title here
7. Title here
8. Title here
9. Title here
10. Title here

Only return the list. No introduction.
`;

    const response = await AI.chat.completions.create({
      model: "gemini-3-flash-preview",
      messages: [{ role: "user", content: improvedPrompt }],
      temperature: 0.8,
      max_tokens: 400,
    });

    const content = response.choices[0].message.content;

    const storedPrompt = `Keyword: ${keyword} | Category: ${category}`;

    await sql`
      INSERT INTO creations (user_id, prompt, content, type)
      VALUES (${userId}, ${storedPrompt}, ${content}, 'blog-title')
    `;

    if (plan !== "premium") {
      await clerkClient.users.updateUserMetadata(userId, {
        privateMetadata: {
          free_usage: free_usage + 1,
        },
      });
    }

    res.json({ success: true, content });

  } catch (error) {
    console.log(error.message);
    res.json({ success: false, message: error.message });
  }
};

export const generateImage = async (req, res)=>{
    try{
        const {userId}= req.auth();
        const{prompt, publish}= req.body;
        const plan=req.plan;

        if(plan !=='premium'){
            return res.json({success: false, message: "This feature is available for premium subscriptions."})
        }

        const formData = new FormData()
        formData.append('prompt', prompt)
        const {data} = await axios.post("https://clipdrop-api.co/text-to-image/v1", formData, {
            headers: {'x-api-key': process.env.CLIPDROP_API_KEY,},
            responseType: "arraybuffer",
        })

        const base64Image = `data:image/png;base64,${Buffer.from(data, 'binary').toString('base64')}`;

        const {secure_url} = await cloudinary.uploader.upload(base64Image)

        await sql `INSERT INTO creations (user_id, prompt, content, type, publish) VALUES (${userId}, ${prompt}, ${secure_url}, 'image', ${publish ?? false})`;

        res.json({ success: true, content: secure_url })
    }
    catch(error){
        console.log(error.message)
        res.json({success: false, message: error.message})
    }
}

export const removeImageBackground = async (req, res)=>{
    try{
        const {userId}= req.auth();
        const image = req.file;
        const plan=req.plan;

        if(plan !=='premium'){
            return res.json({success: false, message: "This feature is available for premium subscriptions."})
        }

        const {secure_url} = await cloudinary.uploader.upload(image.path, {
            transformation: [
                {
                    effect: 'background_removal',
                    background_removal: 'remove_the_background'
                }
            ]
        })

        await sql `INSERT INTO creations (user_id, prompt, content, type) VALUES (${userId}, 'Remove background from image', ${secure_url}, 'image')`;

        res.json({ success: true, content: secure_url})
    }
    catch(error){
        console.log(error.message)
        res.json({success: false, message: error.message})
    }
}

export const removeImageObject = async (req, res)=>{
    try{
        const {userId}= req.auth();
        const {object}= req.body;
        const image= req.file;
        const plan=req.plan;

        if(plan !=='premium'){
            return res.json({success: false, message: "This feature is available for premium subscriptions."})
        }

        const {public_id} = await cloudinary.uploader.upload(image.path)

        const image_url = cloudinary.url(public_id,{
            transformation: [{effect: `gen_remove:${object}`}],
            resource_type: 'image'
        })
        await sql `INSERT INTO creations (user_id, prompt, content, type) VALUES (${userId}, ${`Removed ${object} from image`}, ${image_url}, 'image')`;

        res.json({ success: true, content: image_url})
    }
    catch(error){
        console.log(error.message)
        res.json({success: false, message: error.message})
    }
}

export const resumeReview = async (req, res) => {
  try {
    const { userId } = req.auth();
    const resume = req.file;
    const plan = req.plan;

    if (plan !== 'premium') {
      return res.json({
        success: false,
        message: "This feature is available for premium subscriptions."
      });
    }

    if (resume.size > 5 * 1024 * 1024) {
      return res.json({
        success: false,
        message: "Resume file size exceeds allowed size (5MB)."
      });
    }

    const dataBuffer = fs.readFileSync(resume.path);
    const pdfData = await pdf(dataBuffer);

    // Prompt for AI only
    const aiPrompt = `Review the following resume and provide constructive feedback on its strengths, weakness, and areas for improvement:\n\n${pdfData.text}`;

    const response = await AI.chat.completions.create({
      model: "gemini-3-flash-preview",
      messages: [
        {
          role: "user",
          content: aiPrompt,
        },
      ],
      temperature: 0.7,
      max_tokens: 1000,
    });

    const content = response.choices[0].message.content;

    // Store only a short prompt in DB
    await sql`
      INSERT INTO creations (user_id, prompt, content, type)
      VALUES (${userId}, 'Review the uploaded resume', ${content}, 'resume-review')
    `;

    res.json({ success: true, content });

  } catch (error) {
    console.log(error.message);
    res.json({ success: false, message: error.message });
  }
};