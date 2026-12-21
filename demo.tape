# Demo for charmbracelet/vhs: `vhs demo.tape` writes demo.gif.
# Runs offline by default with the recorded fixtures (no key, no network).
# To run against the real API instead: `cp .env.example .env`, set
# OPENAI_API_KEY in .env, then remove the `OPENAI_API_KEY=` prefix below.

Output demo.gif

Set FontSize 16
Set Width 1200
Set Height 900
Set Padding 20
Set TypingSpeed 35ms

Type "OPENAI_API_KEY= bun test"
Enter
Sleep 12s

Type "OPENAI_API_KEY= bun run quoter input.md"
Enter
Sleep 4s

Type "head -n 22 out/report.md"
Enter
Sleep 4s

Type "head -n 10 out/drafts/B.md"
Enter
Sleep 4s
