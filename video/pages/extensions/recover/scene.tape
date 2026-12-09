Output public/pages/extensions/recover/scene.mp4
Source tapes/common/settings.tape
Set TypingSpeed 38ms

Hide
Type "node scenes/run.mjs pages/extensions/recover"
Enter
Wait+Screen@100s /ready/
Show
Sleep 1s
# cue: read
Type "Read the greeting helper, then check the workspace"
Sleep 450ms
Enter
Sleep 5s
Hide
Wait+Screen@45s /The demo Pi process was interrupted\./
Show
# cue: resume
Sleep 2s
Type "node scenes/run.mjs pages/extensions/recover --resume"
Sleep 400ms
Enter
Hide
Wait+Screen@100s /ready/
Show
Sleep 1200ms
Type "What should I check before I retry?"
Sleep 450ms
Enter
Sleep 1350ms
# cue: note
Sleep 4800ms
# cue: check
Sleep 2800ms
