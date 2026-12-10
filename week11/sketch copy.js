let searchWh = 0.0424;          // Wh per Google search (Google 2009, adjusted: arXiv 2407.16894)
let waterPerWh = 1.08;          // mL of water per Wh (Google, 2025)
let overhead = 2.4;             // whole data center vs. GPU only (Google, 2025)
let chatgptPerDay = 2500000000; // ChatGPT prompts per day (OpenAI, 2025)
let poolMl = 2500000000;        // mL in an Olympic pool

let options = [
  { label: "OpenAI's claim", water: 0.32, note: "Sam Altman, 2025 (no method published)" },
  { label: "Text",      file: "text_generation.csv" },
  { label: "Reasoning", file: "reasoning.csv" },
  { label: "Image",     file: "image_generation.csv" }
];

let choice = 0;   // selected button
let shown = 0;    // drops drawn so far

function setup() {
  createCanvas(800, 500);

  // load each CSV file from the media folder
  for (let i = 1; i < options.length; i++) {
    loadTable("media/" + options[i].file, "csv", "header", function (table) {
      gotTable(i, table);
    });
  }
}

// median energy of all models in the file, turned into water per prompt
function gotTable(i, table) {
  let values = [];
  for (let v of table.getColumn("total_gpu_energy")) {
    if (parseFloat(v) > 0) values.push(parseFloat(v));
  }
  options[i].water = median(values) * overhead * waterPerWh;
  options[i].note = "Median of " + values.length + " open models (AI Energy Score, Hugging Face)";
}

function draw() {
  background(20);
  drawButtons();

  let o = options[choice];
  fill(255);
  // if (o.water === undefined) {
  //   textSize(16);
  //   text("Loading " + o.file + "...", 30, 110);
  //   return;
  // }

  let searchWater = searchWh * waterPerWh;
  let ratio = o.water / searchWater;

  textSize(28);
  text("1 AI prompt = the water of " + round(ratio) + " Google searches", 30, 110);
  textSize(13);
  text(o.note, 30, 135);

  // one circle per Google search, added a few at a time
  if (shown < ratio) shown += 2;
  let size = min(40, floor(sqrt((740 * 250) / ratio)));
  let perRow = floor(740 / size);
  fill(60, 160, 255);
  for (let i = 0; i < min(shown, round(ratio)); i++) {
    let x = 30 + (i % perRow) * size + size / 2;
    let y = 170 + floor(i / perRow) * size + size / 2;
    circle(x, y, size * 0.7);
  }

  // scale up to a year of ChatGPT
  let pools = (o.water * chatgptPerDay * 365) / poolMl;
  fill(255);
  textSize(16);
  text("Each circle is one Google search. At ChatGPT's 2.5 billion prompts a day,", 30, 455);
  text("that's " + round(pools) + " Olympic pools of water a year.", 30, 478);
}

function drawButtons() {
  textSize(15);
  for (let i = 0; i < options.length; i++) {
    if (i === choice) fill(255);
    else fill(70);
    rect(30 + i * 185, 20, 175, 44);

    if (i === choice) fill(0);
    else fill(255);
    text(options[i].label, 45 + i * 185, 47);
  }
}

function mousePressed() {
  for (let i = 0; i < options.length; i++) {
    let x = 30 + i * 185;
    if (mouseX > x && mouseX < x + 175 && mouseY > 20 && mouseY < 64) {
      choice = i;
      shown = 0;
    }
  }
}

function median(values) {
  values.sort(function (a, b) { return a - b; });
  let mid = floor(values.length / 2);
  if (values.length % 2 === 1) return values[mid];
  return (values[mid - 1] + values[mid]) / 2;
}