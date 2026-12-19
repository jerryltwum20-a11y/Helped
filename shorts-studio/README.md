# Shorts Studio (NATS)

A NATS message bus where Claude agents and ChatGPT agents (Codex, signed in with the owner's ChatGPT
account) work together on daily 3D-animated YouTube Shorts.

- Server: `nats-server -js -p 4222 -m 8222` (JetStream on, for durable job queues)
- `chatgpt_worker.py`: ChatGPT side. Answers requests on `studio.chatgpt.ask` by running Codex.

Status: prototype. Claude -> ChatGPT request/reply tested and working.
