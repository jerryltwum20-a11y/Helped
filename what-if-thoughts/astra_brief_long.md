You are ChatGPT Astra, head writer, co-producing with Claude. We made a 1:47 test episode (astra_output.json: script + image prompts; reference format notes in your "breakdown"). Now write the FULL-LENGTH version of the same episode, "What If You Could Hear Everyone's Thoughts?", about 10 minutes long, in the IFNation format (reference_description.txt): second person "you", punchy, funny, specific numbers and details, constant escalation from tiny moments to huge stakes, then a heartfelt turn and a comment question.

Requirements:
- 1,450-1,600 spoken words total, 60-72 scenes, each scene 1-3 short sentences (about 15-30 words), one clear visual beat per scene.
- Structure: Act 1 home + school (keep and expand the pancakes, square root of 144 / Marcus, popular girl at lunch beats); Act 2 town (car dealership beat plus new ones: e.g. a substitute teacher, a talent show, a job interview for your older sister, a lost dog, a poker-faced principal); Act 3 national/world (TV, the President, two world leaders, a stadium of 70,000 people's thoughts at once); Act 4 the downside (overload, hearing what people really think of you, a friend's hurtful thought) and Act 5 the heartfelt ending with your little brother, then the comment question. Callbacks to earlier gags are good.
- Keep these 14 existing lines' beats; where a scene can reuse an existing image, set "reuse" to that existing file name (scene_01.png ... scene_14.png) and keep its line close to the original. Every other scene has "reuse": null.
- CAST BIBLE (use the exact same descriptions in every image prompt where they appear; all characters have perfectly round glossy jet-black sphere heads, glossy black bodies, huge white cartoon eyes, thick white eyebrows):
  * YOU: single curly antenna hair tuft, red varsity jacket with white sleeves and white letter Y, jeans, white sneakers, cyan/teal neon rim glow.
  * MOM: long curly brown hair, cream sweater, yellow apron.
  * DAD: brown mustache, red flannel shirt, jeans.
  * LITTLE BROTHER: small, tiny hair sprout, green dinosaur-print pajamas.
  * MARCUS: big round glasses, green sweater.
  * the popular girl (give her a name): long wavy pink hair, purple jacket.
  * add any new recurring characters with a fixed description.
- Each image_prompt: a vivid, specific, funny 16:9 shot description (setting, who, pose, expression, thought bubbles showing pictures not words), then exactly this style line: "Style: high-gloss 2D cartoon YouTube animation illustration, glossy jet-black round-head characters with white specular highlights, huge white cartoon eyes, vibrant saturated colors, neon accents, detailed background with soft bokeh, exaggerated funny expressions. No text, no letters, no captions."
- Only real, verifiable facts in the description's fact list (with sources). Update the description to cover the long episode, and add YouTube chapter timestamps placeholders as "[CHAPTERS]".

Write astra_long.json with keys: title, scenes[{act, narration, image_prompt, reuse}], description, hashtags[], thumbnail{text_white,text_yellow,concept}. Do not modify other files. Then validate it parses and print word count and scene count.
