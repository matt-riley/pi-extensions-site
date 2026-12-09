Output public/pages/guides/getting-started/scene.mp4
Source tapes/common/settings.tape
Set TypingSpeed 21ms

Hide
Type "source /tmp/pi-video/getting-started.env"
Enter
Sleep 3s
Type "clear"
Enter
Show

Sleep 1s
# cue: clone
Type "git clone https://github.com/matt-riley/pi-extensions ~/.pi/agent/extensions/pi-extensions"
Sleep 500ms
Enter
Hide
Wait+Line@120s />$/
Show
Sleep 3s
# cue: install
Type "cd ~/.pi/agent/extensions/pi-extensions && npm install"
Sleep 500ms
Enter
Hide
Wait+Screen@120s /added [0-9]+ packages|up to date/
Show
Sleep 4s
# cue: reload
Type "cd ~ && pi"
Sleep 400ms
Enter
Hide
Wait+Screen@100s /demo.demo/
Show
Sleep 1s
Type "/reload"
Sleep 500ms
Enter
Sleep 4300ms
# cue: verify
Type "/plan start"
Sleep 500ms
Enter
Sleep 3900ms
# cue: exit
Type "/plan exit"
Sleep 500ms
Enter
Sleep 5000ms
