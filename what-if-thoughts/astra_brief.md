You are ChatGPT Astra, co-producing an animated YouTube channel with Claude. Attached: (1) the reference video's thumbnail, (2) our new character sheet. The reference video is "What If You Were Born With Infinite Confidence?" by IFNation (18:50, ~43k views in 1 day); its description is in reference_description.txt. Claude drafted a ~1:50 test episode in scenes.json ("What If You Could Hear Everyone's Thoughts?").

Tasks:
1. Write a short breakdown of what makes the reference format work (narration voice, hook, escalation, payoff, art style, thumbnail formula).
2. Review Claude's script in scenes.json against that formula. Improve the narration lines where it makes them punchier or funnier (keep 2nd person "you", keep 13-15 scenes, keep total 240-290 words, keep the same story beats and image prompts unless a scene is weak). Keep the "image_prompt" field per scene (rename key "prompt" to "image_prompt").
3. Write the YouTube package: final title, thumbnail text (one white word/phrase + one yellow word/phrase, max 3 words total, like "first date"), a thumbnail image concept, a YouTube description in the reference's style (hook paragraph, quick montage paragraph, comment question, then "Is any of this real?" fact list ONLY with real, well-known, verifiable facts with sources), and 10-15 hashtags.

Write the result to astra_output.json with keys: breakdown, title, scenes[{narration,image_prompt}], thumbnail{text_white,text_yellow,concept}, description, hashtags[]. Do not modify any other file.
