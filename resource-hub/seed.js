import { db } from "./db.js";

const password = process.env.SEED_PASSWORD || "Password123";

if (db.query("SELECT COUNT(*) AS n FROM users").get().n > 0) {
  console.log("Seed skipped: the database already has users.");
  process.exit(0);
}

const hash = await Bun.password.hash(password, { algorithm: "bcrypt", cost: 10 });
const addUser = (name, email, role = "student") =>
  db
    .query("INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?) RETURNING id")
    .get(name, email, hash, role).id;

const admin = addUser("Dr. Meera Rao", "admin@campus.edu", "admin");
const anita = addUser("Anita Sharma", "anita@campus.edu");
const rahul = addUser("Rahul Nair", "rahul@campus.edu");
const sneha = addUser("Sneha Patel", "sneha@campus.edu");

const addListing = (owner, title, category, type, condition, description, price, deposit) =>
  db
    .query(
      `INSERT INTO listings (owner_id,title,description,category,type,condition,price,deposit)
       VALUES (?,?,?,?,?,?,?,?) RETURNING id`
    )
    .get(owner, title, description, category, type, condition, price, deposit).id;

const maths = addListing(anita, "Engineering Mathematics — B.S. Grewal", "Books", "lend", "good",
  "42nd edition. Clean pages, a few pencil notes in chapters 3 and 4. Available for the full semester.", null, 200);
addListing(anita, "Scientific Calculator FX-991ES Plus", "Calculators", "lend", "like-new",
  "Works perfectly. Borrow for exams or lab sessions. Please return with the cover.", null, 300);
addListing(rahul, "Casio FX-82MS Calculator", "Calculators", "sale", "good",
  "Spare calculator from first year. All keys work, light wear on the body.", 450, null);
addListing(rahul, "Arduino Uno R3 Starter Kit", "Project Components", "sale", "like-new",
  "Includes Uno board, breadboard, jumper wires, LEDs and a servo. Used for one mini-project only.", 1200, null);
addListing(sneha, "Physics Lab Coat (Size M)", "Lab Equipment", "lend", "good",
  "Required for the first-year physics lab. Freshly washed.", null, 100);
addListing(sneha, "Drawing Board with Clips", "Stationery", "sale", "fair",
  "A2 drawing board with clips and a T-square. Small scratch on one edge.", 350, null);
addListing(sneha, "Digital Multimeter DT-830B", "Lab Equipment", "lend", "good",
  "Borrow for electronics practicals. Probes included.", null, 150);

db.query(
  `INSERT INTO borrow_requests (listing_id,borrower_id,start_date,due_date,message,status)
   VALUES (?,?,?,?,?,?)`
).run(maths, rahul, "2026-12-16", "2026-12-30", "I need it for the semester exam preparation.", "pending");

db.query("UPDATE listings SET status='requested' WHERE id=?").run(maths);
db.query("INSERT INTO reports (reporter_id,listing_id,reason,details) VALUES (?,?,?,?)").run(
  rahul, maths, "Item already unavailable", "The owner told me it is already given to a friend."
);
db.query("INSERT INTO activities (user_id,action,note) VALUES (?,?,?)").run(admin, "seed", "Demo data loaded");

console.log("Seed complete.");
console.log("Admin:   admin@campus.edu / " + password);
console.log("Student: anita@campus.edu / " + password);
