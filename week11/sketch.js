// Global variable

let searchWh = 0.0424;          // Wh per Google search (Google 2009, adjusted: arXiv 2407.16894)
let waterPerWh = 1.08;          // mL of water per Wh (Google, 2025)
let overhead = 2.4;             // whole data center vs. GPU only (Google, 2025)
let chatgptPerDay = 2500000000; // ChatGPT prompts per day (OpenAI, 2025)
let nycPopulation = 8584629;        // NYC residents (source: US Census)
let flushesPerPerson = 4;     // flushes per person per day - NYC
let showersPerPerson = 1;     // showers per person per day - NYC
let googlePerDay = 1e9; 


let target = 120;  // how tall the cube appears on screen, pixels, in accordance to the zoom  
let focus = 0;   // Maintains the size of the cube while the numbers get larger
let yfloor = 450; // The y floor line that the cubes sit on

// An array of the different csv files and their according names which are housed in an indepdent array
let files = [ { file: "text_generation.csv",  name: "AI prompt (text)" },
  { file: "reasoning.csv",        name: "AI prompt (reasoning)" },
  { file: "image_generation.csv", name: "AI prompt (image)" }
];

let loadedFiles = 0; // A variable that checks if all the files loaded, used in the draw() function

// A class for all the new items that inserted into the code, they set the name, ml count, if they are counted for daily counts
class Items { 
  constructor(name, ml, dailyName, perday){

    this.name = name;
    this.ml = ml;
    this.perday = perday;
    this.dailyName = dailyName;
    this.ref = (perday === undefined);
    this.isDaily = false;
  }

    // The conversation in ml of water used and the visual representation, 1 ml is cubic cm
    sideCm(){ 
      return Math.cbrt(this.ml);
    }

    // If an item can a daily counter, this method will create a "daily twin"
    makeDaily(){
      let day = new Items(this.dailyName, this.ml * this.perday); // Will create a variable and add an object of the class
      day.isDaily = true; // setting the object's boolean check of daily twins as true
      return day; // returns true
    }

  // The method that displays the object, depending on if they are a refrence, single action, or daily total
  display(x, y, zoom) {

    if (this.isDaily) fill(255, 120, 80); // if daily count, the color is orange       
    else if (this.ref) fill(180); // if it is a refrence, the color is grey       
    else fill(60, 160, 255);  // everything else, that is a single action, the color is blue

    let s = this.sideCm() * zoom; // gets the size in pixels, in accordance to the current zoom value
    noStroke();
    rect(x, y - s, s, s); // Draws the cube
    fill(255); // Draws the white label underneath each cube
    textSize(12);
    textLeading(15);
    text(this.name, x, y + 8, s + target * 0.6 - 10); // using the box width, the texts are always wrap into new lines and not of running ontop of new labels
    return s;
  }
}

// Creates a new array 
let Item_list = [];

// adds all items into the array and creates new object for them
addItem(new Items("Average shower", 56781.2, "All NYC showers, 1 day", nycPopulation * showersPerPerson));
addItem(new Items("Single flush", 7570.82, "All NYC flushes, 1 day", nycPopulation * flushesPerPerson));
addItem(new Items("Old Google search (2009)", (0.3 * waterPerWh), "All Google searches, 1 day (2009 figure)", googlePerDay));
addItem(new Items("New Google search", 0.046, "All Google searches, 1 day", googlePerDay));
addItem(new Items("Sam's claim (1 ChatGPT prompt)", 0.32, "All ChatGPT prompts, 1 day", chatgptPerDay));
addItem(new Items("Cup of water", 240));
addItem(new Items("Olympic pool", 2500000000));


function setup() {
  createCanvas(windowWidth, windowHeight); // Canvas dimensions is based on the window height and width
  yfloor = height - 100; // shifts the yfloor for the cube floor in regards to the changed dimensions of the window

  // load each CSV file from the media folder by using a for loop that goes through the array file length 
  for (let i = 0; i < files.length; i++) {
    loadTable("media/" + files[i].file, "csv", "header", function (table) {
      gotTable(i, table);
    });
  }

}

// The function that gets the information from the CSV files from huggingface of different GPU energy consumption
function gotTable(i, table) {
  let values = [];
  for (let v of table.getColumn("total_gpu_energy")) { // gets the value from the GPU energy collumn 
    if (parseFloat(v) > 0) values.push(parseFloat(v)); // Turn the string numbers into ints that the program can read
  }

  let water = median(values) * overhead * waterPerWh; // sets the medium energy consumption of the LLM model in question

  addItem(new Items(files[i].name, water, files[i].name + ", all ChatGPT prompts, 1 day", chatgptPerDay)); // adds the daily count to the item array, equating the energy consumption of the LLM with the amount of chatGPT daily prompts 
  loadedFiles++; // Adds another number to the counter, so the code can check all the appropriate files are loaded
}

function draw() {
  background(20);
  fill(255);

  // The draw function checks if all the appropriate files have been loaded successfully, once done the draw function continues to run
  if (loadedFiles < files.length) {
    textSize(16);
    text("Loading...", 30, 110);
    return;
  }

  // Determines how big the current cube is 
  let i = floor(focus); // checks the distance of the last and next cube, to avoid it from going past it or over another cube
  let t = focus - i;
  let next = min(i + 1, Item_list.length - 1);

  // Declares the variables to the current and last position of the cube
  let a = log(Item_list[i].sideCm());
  let b = log(Item_list[next].sideCm());
  let current = exp(lerp(a, b, t)); // the size in between the current and next cube

  let zoom = target / current; // determines the zoom amount that allows more numbers to fit in a cube, as if the sketch is zooming it in view of the cubes

  // determines where every cube should go
  let x = 0; // every frame, x starts at 0
  let xs = []; // an array that saves every first poisiton of each cube
  for (let k = 0; k < Item_list.length; k++) {
    let s = Item_list[k].sideCm() * zoom;
    xs.push(x);
    x = x + s + target * 0.6; // the x position then shifts along by the cube's width plus the extra gap (target * 0.6)
  }

  // ci and cn are the centres of the current and next cubes
  let ci = xs[i] + Item_list[i].sideCm() * zoom / 2; 
  let cn = xs[next] + Item_list[next].sideCm() * zoom / 2;
  let focusX = lerp(ci, cn, t); // focusx blends between them using lerp

  push();
  translate(width / 2 - focusX, 0); // 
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