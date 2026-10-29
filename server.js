const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const tripcode = require('tripcode');
const he = require('he');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// --- IN-MEMORY STORAGE (No Redis, No Database!) ---
// Maps tripcode strings directly to active room objects stored in server RAM
const activeRooms = new Map();

// Helper function to broadcast the current list of active oracle readers to all connected browser clients
function broadcastReadersList() {
  const tripcodes = [], wallet_addresses = [], sums = [], trading = [];
  
  for (const [tc, data] of activeRooms.entries()) {
    if (data.oracleWs) { // Only list rooms that have an active connected Oracle
      tripcodes.push(data.tripcode);
      wallet_addresses.push(data.wallet_address || "");
      sums.push(data.sum || 0);
      trading.push(data.trading || false);
    }
  }

  const payload = JSON.stringify({ type: 'READERS_UPDATE', tripcodes, trading, sums, wallet_addresses });
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

// --- WEBSOCKET REAL-TIME SIGNALING & STATE HANDLER ---
wss.on('connection', (ws) => {
  let currentTripcode = null;
  let clientRole = null; // 'oracle' or 'querent'

  ws.on('message', (message) => {
    let data;
    try {
      data = JSON.parse(message);
    } catch (e) {
      return; // Ignore malformed JSON
    }

    // 1. Oracle initiates/creates a room
    if (data.type === 'INITIATE') {
      const decodedTrip = tripcode(he.decode(data.trips));
      currentTripcode = decodedTrip;
      clientRole = 'oracle';

      const roomData = activeRooms.get(decodedTrip) || {
        sequence: null,
        tripcode: decodedTrip,
        hail: null,
        wallet_address: data.wallet_address || "",
        sum: data.sum || 0,
        trading: data.trading || false
      };

      roomData.sequence = JSON.parse(he.decode(data.sequence));
      roomData.oracleWs = ws;
      activeRooms.set(decodedTrip, roomData);

      ws.send(JSON.stringify({ type: 'INITIATED', tripcode: decodedTrip }));
      broadcastReadersList();
    }

    // 2. Querent requests sequence data for a tripcode
    if (data.type === 'GET_SEQUENCE') {
      const tc = he.decode(data.tripcode);
      const room = activeRooms.get(tc);
      if (room) {
        ws.send(JSON.stringify({ type: 'SEQUENCE_DATA', sequence: JSON.stringify(room.sequence) }));
      } else {
        ws.send(JSON.stringify({ type: 'ERROR', message: "Session expired or not found" }));
      }
    }

    // 3. Querent sends Magick / Query
    if (data.type === 'MAGICK') {
      const tc = he.decode(data.tripcode);
      currentTripcode = tc;
      clientRole = 'querent';

      const room = activeRooms.get(tc);
      if (room) {
        room.hail = JSON.parse(he.decode(data.sequence));
        room.querentWs = ws;

        // Instantly push the query to the Oracle via WebSocket (No HTTP polling needed!)
        if (room.oracleWs && room.oracleWs.readyState === WebSocket.OPEN) {
          room.oracleWs.send(JSON.stringify({ type: 'HAIL_RECEIVED', sequence: JSON.stringify(room.hail) }));
        }
      }
    }

    // 4. Cleanup when session is established or deleted
    if (data.type === 'DELETE_ORACLE' || data.type === 'ESTABLISHED') {
      if (currentTripcode) {
        activeRooms.delete(currentTripcode);
        broadcastReadersList();
      }
    }
  });

  // Automatically clean up memory when an Oracle or Querent closes their browser window/tab
  ws.on('close', () => {
    if (currentTripcode && clientRole === 'oracle') {
      activeRooms.delete(currentTripcode);
      broadcastReadersList();
    }
  });
});

// Fallback frontend handler
app.all('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'thought.html'));
});

// Bind to the port provided by the host (or default to 3000 locally)
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`P2P Tarot Server running smoothly on port ${PORT}`);
});

module.exports = server;
