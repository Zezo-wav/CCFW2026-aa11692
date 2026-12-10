let searchWh = 0.0424;          // Wh per Google search (Google 2009, adjusted: arXiv 2407.16894)
let waterPerWh = 1.08;          // mL of water per Wh (Google, 2025)
let overhead = 2.4;             // whole data center vs. GPU only (Google, 2025)
let chatgptPerDay = 2500000000; // ChatGPT prompts per day (OpenAI, 2025)
let nycPopulation = 8584629;        // NYC residents (source: US Census)
let flushesPerPerson = 4;     // flushes per person per day (source: ?)
let showersPerPerson = 1;     // showers per person per day (source: ?)
let googlePerDay = 1e9; 


let target = 120;    
let focus = 0;        
let yfloor = 450;

let files = [ { file: "text_generation.csv",  name: "AI prompt (text)" },
  { file: "reasoning.csv",        name: "AI prompt (reasoning)" },
  { file: "image_generation.csv", name: "AI prompt (image)" }
];

let loadedFiles = 0; 

class Items {
  constructor(name, ml, dailyName, perday){

    this.name = name;
    this.ml = ml;
    this.perday = perday;
    this.dailyName = dailyName;
    this.ref = (perday === undefined);
    this.isDaily = false;
  }


    sideCm(){
      return Math.cbrt(this.ml);
    }

    makeDaily(){
      let day = new Items(this.dailyName, this.ml * this.perday);
      day.isDaily = true;
      return day;
    }

  display(x, y, zoom) {

    if (this.isDaily) fill(255, 120, 80);        
    else if (this.ref) fill(180);         
    else fill(60, 160, 255);  

    let s = this.sideCm() * zoom;
    noStroke();
    rect(x, y - s, s, s);
    fill(255);
    textSize(12);
    textLeading(15);
    text(this.name, x, y + 8, s + target * 0.6 - 10);
    return s;
  }
}

let Item_list = [];

addItem(new Items("Average shower", 56781.2, "All NYC showers, 1 day", nycPopulation * showersPerPerson));
addItem(new Items("Single flush", 7570.82, "All NYC flushes, 1 day", nycPopulation * flushesPerPerson));
addItem(new Items("Old Google search (2009)", (0.3 * waterPerWh), "All Google searches, 1 day (2009 figure)", googlePerDay));
addItem(new Items("New Google search", 0.046, "All Google searches, 1 day", googlePerDay));
addItem(new Items("Sam's claim (1 ChatGPT prompt)", 0.32, "All ChatGPT prompts, 1 day", chatgptPerDay));
addItem(new Items("Cup of water", 240));
addItem(new Items("Olympic pool", 2500000000));


console.log(Item_list.length);

function setup() {
  createCanvas(windowWidth, windowHeight);
  yfloor = height - 100;

  // load each CSV file from the media folder
  for (let i = 0; i < files.length; i++) {
    loadTable("media/" + files[i].file, "csv", "header", function (table) {
      gotTable(i, table);
    });
  }

}

function gotTable(i, table) {
  let values = [];
  for (let v of table.getColumn("total_gpu_energy")) {
    if (parseFloat(v) > 0) values.push(parseFloat(v));
  }

  let water = median(values) * overhead * waterPerWh;

  addItem(new Items(files[i].name, water, files[i].name + ", all ChatGPT prompts, 1 day", chatgptPerDay));
  loadedFiles++;

  console.log(Item_list);
}

function draw() {
  background(20);
  fill(255);

  if (loadedFiles < files.length) {
    textSize(16);
    text("Loading...", 30, 110);
    return;
  }


  let i = floor(focus);
  let t = focus - i;
  let next = min(i + 1, Item_list.length - 1);
  let a = log(Item_list[i].sideCm());
  let b = log(Item_list[next].sideCm());
  let current = exp(lerp(a, b, t));

  let zoom = target / current;


  let x = 0;
  let xs = [];
  for (let k = 0; k < Item_list.length; k++) {
    let s = Item_list[k].sideCm() * zoom;
    xs.push(x);
    x = x + s + target * 0.6;
  }


  let ci = xs[i] + Item_list[i].sideCm() * zoom / 2;
  let cn = xs[next] + Item_list[next].sideCm() * zoom / 2;
  let focusX = lerp(ci, cn, t);

  push();
  translate(width / 2 - focusX, 0);
  stroke(80);
  line(0, yfloor, x, yfloor);
  noStroke();
  for (let k = 0; k < Item_list.length; k++) {
    Item_list[k].display(xs[k], yfloor, zoom);
  }
  pop();

 drawHeader(zoom)
 drawIntro();
}


function median(values) {
  values.sort(function (a, b) { return a - b; });
  let mid = floor(values.length / 2);
  if (values.length % 2 === 1) return values[mid];
  return (values[mid - 1] + values[mid]) / 2;
}

function mouseWheel(event) {
  focus = focus + event.delta * 0.002;
  if (focus < 0) focus = 0;
  let last = Item_list.length - 1.4;
  if (focus > last) focus = last;
  return false;
}

function addItem(item) {
  Item_list.push(item);
  if (!item.ref) Item_list.push(item.makeDaily());
  Item_list.sort(function(a,b) {return a.ml - b.ml;});
}

function drawIntro() {
  let alpha = map(focus, 0, 0.5, 255, 0);
  if (alpha <= 0) return;
  fill(255, alpha);
  textSize(16);
  textAlign(CENTER);
  text("Every cube holds exactly as much water as it shows.", width / 2, 140);
  text("It starts with a single Google search.", width / 2, 164);
  textAlign(LEFT);
}

function drawHeader(zoom) {
  fill(255);
  textSize(18);
  text("How much water?", 20, 32);
  fill(150);
  textSize(12);
  text("Scroll to zoom out", 20, 52);
  text("1 cm = " + nf(zoom, 0, 3) + " px", 20, 70);
  
  let ky = 84;
  let labels = ["One action", "One day", "Reference"];
  let cols = [[60, 160, 255], [255, 120, 80], [180, 180, 180]];
  for (let k = 0; k < 3; k++) {
    fill(cols[k][0], cols[k][1], cols[k][2]);
    rect(20, ky + k * 18, 10, 10);
    fill(200);
    text(labels[k], 38, ky + 9 + k * 18);
  }
}