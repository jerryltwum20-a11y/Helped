"""ChatGPT side of the studio: answers NATS requests by running Codex (ChatGPT login) with the given prompt.
Subject: studio.chatgpt.ask  (request/reply). Payload: {"prompt": "...", "model": "gpt-6.3-astra"}"""
import asyncio, json, subprocess, tempfile
import nats

async def main():
    nc = await nats.connect("nats://127.0.0.1:4222")
    async def handle(msg):
        req = json.loads(msg.data)
        with tempfile.TemporaryDirectory() as wd:
            r = await asyncio.to_thread(subprocess.run,
                ["codex", "exec", "--skip-git-repo-check", "-m", req.get("model", "gpt-6.3-astra"),
                 "--sandbox", "read-only", "-c", 'approval_policy="never"', "-o", f"{wd}/answer.txt", "-"],
                input=req["prompt"], text=True, capture_output=True, cwd=wd, timeout=900)
            try: ans = open(f"{wd}/answer.txt").read()
            except FileNotFoundError: ans = (r.stdout + r.stderr)[-2000:]
        await msg.respond(json.dumps({"answer": ans.strip()}).encode())
    await nc.subscribe("studio.chatgpt.ask", queue="chatgpt", cb=handle)
    print("chatgpt worker listening on studio.chatgpt.ask", flush=True)
    await asyncio.Event().wait()

asyncio.run(main())
