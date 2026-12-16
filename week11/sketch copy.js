let searchWh = 0.0424;          
let waterPerWh = 1.08;         
let overhead = 2.4;           
let chatgptPerDay = 2500000000;
let poolMl = 2500000000;       

let options = [
  { label: "OpenAI's claim", water: 0.32, note: "Sam Altman, 2025 (no method published)" },
  { label: "Text",      file: "text_generation.csv" },
  { label: "Reasoning", file: "reasoning.csv" },
  { label: "Image",     file: "image_generation.csv" }
];

let choice = 0;   
let shown = 0;   

function setup() {
  createCanvas(800, 500);

  for (let i = 1; i < options.length; i++) {
    loadTable("media/" + options[i].file, "csv", "header", function (table) {
      gotTable(i, table);
    });
  }
}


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

  let searchWater = searchWh * waterPerWh;
  let ratio = o.water / searchWater;

  textSize(28);
  text("1 AI prompt = the water of " + round(ratio) + " Google searches", 30, 110);
  textSize(13);
  text(o.note, 30, 135);

  
  if (shown < ratio) shown += 2;
  let size = min(40, floor(sqrt((740 * 250) / ratio)));
  let perRow = floor(740 / size);
  fill(60, 160, 255);
  for (let i = 0; i < min(shown, round(ratio)); i++) {
    let x = 30 + (i % perRow) * size + size / 2;
    let y = 170 + floor(i / perRow) * size + size / 2;
    circle(x, y, size * 0.7);
  }

  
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