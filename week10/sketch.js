
  let handPose;
  let video;
  let hands = [];

  let trackFiles = ["media/drums1.mp3", "media/guitar1.mp3", "media/guitar3a.mp3"];
  let tipNames = ["index_finger_tip", "middle_finger_tip", "pinky_finger_tip"];
  let knuckleNames = ["index_finger_mcp", "middle_finger_mcp", "pinky_finger_mcp"];

  let tracks = [];
  let started = false;

  async function setup() {
    createCanvas(640, 480);

    handPose = await ml5.handPose({ maxHands: 1, flipped: false });

    video = createCapture(VIDEO);
    video.size(640, 480);
    video.hide();

    for (let i = 0; i < trackFiles.length; i++) {
      tracks[i] = createAudio(trackFiles[i]);
    }

    handPose.detectStart(video, gotHands);
  }

  function draw() {

    if (!started) {
      background(20);
      fill(255);
      textAlign(CENTER, CENTER);
      textSize(18);
      text("Click anywhere to start", width / 2, height / 2);
      return; 
    }

    translate(width, 0);
    scale(-1, 1);
    image(video, 0, 0, width, height);

    if (hands.length > 0) {
      let hand = hands[0];

      for (let i = 0; i < 3; i++) {
        let tip = hand[tipNames[i]];
        let knuckle = hand[knuckleNames[i]];

        if (tip.y < knuckle.y) {
          tracks[i].volume(1); 
          fill(0, 255, 0); 
        }
        else {
          tracks[i].volume(0);
          fill(255, 0, 0);     
        }
        circle(tip.x, tip.y, 30);
      }
    }
  }

  function mousePressed() {
    if (!started) {
      for (let i = 0; i < tracks.length; i++) {
        tracks[i].loop(); 
      }
      started = true;
    }
  }

  function gotHands(results) {
    hands = results;
  }