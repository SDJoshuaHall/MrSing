# Bloop the Sing-Along Monster

A cute monster that listens through the microphone. The louder kids sing, the happier Bloop gets. When it's quiet, Bloop gets sad (and eventually cries).

**Play it:** https://sdjoshuahall.github.io/MrSing/

## How to use

1. Open the link in Safari or Chrome (phone, tablet or computer).
2. Tap **Wake up Bloop!** and allow the microphone.
3. Sing!

Five stars at the bottom fill up as Bloop gets happier.

## Grown-up settings

Tap **Grown-ups** (top right) to adjust how loud kids need to be. If Bloop is happy when nobody is singing, slide toward "Big voices". If Bloop stays sad during loud singing, slide toward "Tiny voices". A live meter shows what the microphone hears.

No microphone? Tap **Try without a microphone**, then hold the spacebar or press and hold the screen to "sing".

## Little Lamb Sing-Along

A second version lives at https://sdjoshuahall.github.io/MrSing/lamb/

- Pick a song from the Children's Songbook or Hymns for Home and Church.
- The first time, open the song on ChurchofJesusChrist.org, copy the words from **Lyrics Only**, and paste them in. Words are saved only on that device (use Grown-ups → Move songs to copy them to another device).
- A bouncing ball hops along the words. Use the Slower/Faster slider to change the speed, or tap the speed readout to type a percentage or a BPM (beats per minute).
- Optional: Grown-ups → Learn from the recording. Download the song's **Vocal** and **Accompaniment** MP3s from its page and choose both. The app subtracts the piano, listens for where each syllable is sung, and matches it to the words. Play it back to check, and fix any slips by tapping along with the recording. The MP3s stay on the device and are never uploaded or stored.
- No pianist? After learning from the recording with both MP3s, the Accompaniment plays along with the song: it starts with the recording's own introduction (a ♪ shows until the 3-2-1), follows the ball, and slows down or speeds up with the speed setting without changing key. Turn it on or off in Grown-ups → This song. The MP3 is kept only in this browser on this device. While it plays, the app turns on the phone's echo cancellation and subtracts the piano from what the mic hears, so the lamb listens to the kids, not the piano. For best results, play it from a speaker a few steps away from the phone.
- Optional: Grown-ups → Teach the rhythm. Tap along once while singing (or while the recording plays) so the ball follows the real rhythm of the song.
- The louder the kids sing, the faster the lamb runs and the higher it jumps. At the end, the shepherd comes and the lamb jumps into his arms.
- Game mode (on by default; switch it off in Grown-ups): every syllable earns points for being sung on time, and for being on pitch when the song was learned from the recording (that's where the tune comes from). A note lane above the words shows each note coming up and the kids' voice as they sing. Words are rated Perfect, Great, Good or Miss, a streak of good notes raises the multiplier up to ×4, and the end screen shows the points, how much was on pitch and the best streak. Each song remembers its best score on that device. The words are scored by timing, not by speech recognition, so no voices leave the device.

## Little Lamb Sing-Along Game (the simpler rebuild)

A rebuild of the lamb version, made for singing as a group: https://sdjoshuahall.github.io/MrSing/sing/

**The picture is a real-time 3D world.** During the song the lamb travels home to his shepherd: out of the meadow, through a forest, across a brook and over the hills, jumping logs, rocks, streams, fences and stone walls on the way.
- Louder singing makes him run faster and leap higher. Quiet singing makes him walk with his head low. Either way he gets home just as the song ends.
- When he is close enough, he jumps right on the beat.
- Every flower the children earned is waiting around the shepherd at the end.
- The land is different every time the song is played.
- On a slower phone the picture gets a little simpler to stay smooth. If 3D can't load at all, the words, ball and flowers still work.
- The code is in `sing/world/`. The lamb and shepherd are sculpted by `sing/tools/bake.mjs`, which writes `sing/world/models.bin` (run `node sing/tools/bake.mjs` only after changing a shape). Drawing is done with three.js, loaded from jsDelivr.

- **Set up a song once** (Grown-ups → Add a song):
  1. Paste the words from **Lyrics Only** on the song's page.
  2. Optionally choose its **Sheet Music** PDF. The page reads the melody from it (notes, rhythm, and which syllable goes on which note), so the ball bounces with the tune's real rhythm and hops higher when the tune goes up.
  3. Optionally choose its **Accompaniment** MP3.
  4. Tap once as each line starts while the piano plays (or while you sing), and once more when the singing ends. Until then, the ball follows the sheet music at the speed printed on it (or a steady beat without sheet music).
- **The piano MP3 is the clock:**
  - The ball is timed against it, so it can't drift.
  - Speed changes slow or speed up the piano without changing its key.
  - With a live pianist, leave the MP3 out (or switch it off), and the ball follows the tapped timing after a 3-beat count-in.
- **Flowers, not points:**
  - Each line grows up to 3 flowers in the meadow. It's scored on how many voices join in, how strongly, and whether they start on time.
  - Loudness is measured against the room and piano during the song's introduction, so the piano alone doesn't count.
  - The shepherd counts the flowers at the end.
- **Line challenges** (switch on or off in Grown-ups):
  - Some lines get a surprise, shown one line ahead with a picture.
  - The lamb listens for these: Whisper, Lion, Start tiny/grow big, Start big/get tiny, and Sing it in your head.
  - These are just for fun and score like a normal line: Smile, Hands on head, One foot, and more.
  - Pick which ones are in the mix, and whether they come on a few lines, about half, or every line.
- **If the ball is a little early or late:** use Grown-ups → Ball timing → Earlier/Later.

- **The sheet music reader** works with the PDFs on the Church's song pages, which are made with music notation software, so the notes are stored as symbols rather than a picture. It loads pdf.js from cdnjs the first time a PDF is chosen. Only the melody it reads (beats, note heights and syllables) is saved; the PDF itself isn't kept.

No song words, sheet music or recordings are stored in this repository.

## One-Voice Choir

Sing every part of an a cappella song yourself: https://sdjoshuahall.github.io/MrSing/acappella/

- Works best on a computer with **wired headphones**, in Chrome, Edge or Safari.
- The first song is "Amazing Grace" (public domain tune and words) in an original four-part setting for low voices, G2 to D4 as written. Change the key, speed and number of verses at the top.
- **Sound setup** measures the delay between your headphones and microphone, so layers line up. Do it once for each microphone and headphone pair.
- Pick a part and press **Record**. You hear the starting note, a count-in, a guide tone and the other parts. The white line shows the pitch you're singing.
- Redo the whole part or just one phrase. Undo goes back one recording, and Earlier/Later shifts a part in 5 millisecond steps.
- Mix with volume, left/right, mute, solo and room echo.
- **Download the song** makes a finished WAV. **Download separate parts** makes a ZIP with one dry 24-bit WAV per part, plus a file listing its notes, timing and words. These are meant for teaching a singing voice model later.
- Recordings are saved in this browser on this device and are never uploaded. Clearing the browser's site data deletes them, so download the parts you want to keep. Each key, speed and verse count keeps its own set.

## Privacy

Everything happens in the browser, and no sound is sent anywhere. The sing-along games don't record the microphone. One-Voice Choir does record, and keeps the recordings only in your browser.
