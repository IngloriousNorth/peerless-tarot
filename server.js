const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const tripcode = require('tripcode');
const { check, validationResult } = require('express-validator');
const he = require('he');

const app = express();

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// --- IN-MEMORY STORAGE (No Redis, No WebSockets!) ---
// Stores active rooms mapped directly in server RAM
const activeRooms = new Map();

// Helper to set or update a room in memory
function setReader(trips, data) {
  activeRooms.set(trips, data);
}

function getReader(trips) {
  return activeRooms.get(trips) || null;
}

app.post("/pong", (req, res) => {
  const { trips } = req.body;
  if (trips) {
    const reader = getReader(trips);
    if (reader) setReader(trips, reader); 
  }
  res.end();
});

app.post("/initiate", [
  check("trips").not().isEmpty().trim().escape(),
  check("sequence").not().isEmpty().custom(value => {
    try { JSON.parse(value); } catch (e) { return false; }
    return true;
  }).trim().escape()
], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const trips = tripcode(he.decode(req.body.trips));

  const readerData = {
    sequence: JSON.parse(he.decode(req.body.sequence)),
    tripcode: trips,
    hail: null,
    wallet_address: req.body.wallet_address || "",
    sum: req.body.sum || 0,
    trading: req.body.trading || false
  };

  setReader(trips, readerData);
  res.json({ tripcode: trips });
});

app.get("/sequence/:tripcode", [check("tripcode").not().isEmpty().trim().escape()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const tc = he.decode(req.params.tripcode);
  const reader = getReader(tc);

  if (!reader) return res.status(404).json({ error: "Session expired or not found" });

  res.json({
    sequence: JSON.stringify(reader.sequence)
  });
});

app.post("/magick", [
  check("tripcode").not().isEmpty().trim().escape(),
  check("sequence").not().isEmpty().custom(value => {
    try { JSON.parse(value); } catch (e) { return false; }
    return true;
  }).trim().escape()
], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const tc = decodeURIComponent(decodeURIComponent(req.body.tripcode));
  const reader = getReader(tc) || {};

  reader.tripcode = tc;
  reader.hail = JSON.parse(he.decode(req.body.sequence));

  setReader(tc, reader);
  res.end();
});

app.get("/hail/:tripcode", [
  check("tripcode").not().isEmpty().trim().escape()
], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const trips = tripcode(he.decode(req.params.tripcode));
  const reader = getReader(trips);

  if (reader && reader.hail) {
    res.json({
      sequence: JSON.stringify(reader.hail)
    });
  } else {
    res.end();
  }
});

app.post("/established/:tripcode", [check("tripcode").not().isEmpty().trim().escape()], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const trips = tripcode(he.decode(req.params.tripcode));
  const reader = getReader(trips);

  if (reader) {
    activeRooms.delete(trips);
  }

  res.json({
    sum: reader ? reader.sum : 0,
    wallet_address: reader ? reader.wallet_address : ""
  });
});

app.post("/delete_oracle/:tripcode", [check("tripcode").not().isEmpty().trim().escape()], (req, res) => {
  const trips = tripcode(he.decode(req.params.tripcode));
  activeRooms.delete(trips);
  res.end();
});

app.get("/readers", (req, res) => {
  const tripcodes = [], wallet_addresses = [], sums = [], trading = [];

  for (const [tc, reader] of activeRooms.entries()) {
    if (reader) {
      wallet_addresses.push(reader.wallet_address || "");
      sums.push(reader.sum || 0);
      tripcodes.push(reader.tripcode);
      trading.push(reader.trading || false);
    }
  }

  res.json({ tripcodes, trading, sums, wallet_addresses });
});

app.get("/web3/:tripcode", check("tripcode").not().isEmpty().trim().escape(), (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const tc = he.decode(req.params.tripcode);
  const reader = getReader(tc);

  if (!reader) return res.status(404).json({ error: "Not found" });

  return res.json({ sum: reader.sum, wallet_address: reader.wallet_address });
});

app.all('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'thought.html'));
});

// Start standard Express server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

module.exports = app;
