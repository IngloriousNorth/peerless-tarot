function threeThreeThreeSpread(cb) {
  var arrDigits = [];

  // Helper to check if a card (ignoring sign) is already in arrDigits
  function isAlreadyDrawn(cardIndex) {
    return arrDigits.some(function(val) {
      return Math.abs(val) === cardIndex;
    });
  }

  // Helper to apply optional upside-down (negative) reversal
  function applyOrientation(cardIndex, allowReverse) {
    if (!allowReverse) return cardIndex;
    var upsidedown = Math.floor(Math.random() * 2);
    return upsidedown === 1 ? cardIndex * -1 : cardIndex;
  }

  getData(arrDigits, isAlreadyDrawn, function(err, data) {
    if (err) return cb(err);
    arrDigits.push(applyOrientation(data, true));

    getData(arrDigits, isAlreadyDrawn, function(err, data) {
      if (err) return cb(err);
      // Reversal block left commented out to match your original logic
      /* arrDigits.push(applyOrientation(data, true)); */
      arrDigits.push(data);

      getData(arrDigits, isAlreadyDrawn, function(err, data) {
        if (err) return cb(err);
        // Reversal block left commented out to match your original logic
        /* arrDigits.push(applyOrientation(data, true)); */
        arrDigits.push(data);

        cb(null, arrDigits);
      });
    });
  });
}

function getData(arrDigits, isAlreadyDrawn, cb) {
  const proxyUrl = "https://qrngproxy.vercel.app/api/proxy?length=1";

  $.get(proxyUrl)
    .done(function(response) {
      // Support both direct object and JSON string responses
      var payload = typeof response === "string" ? JSON.parse(response) : response;

      if (payload && typeof payload.qrn === "string") {
        var parsedValue = parseInt(payload.qrn, 16);

        if (!isNaN(parsedValue)) {
          // Map parsed hex value down to 0-76 (77 cards total)
          var cardIndex = Math.abs(parsedValue) % 77;

          if (!isAlreadyDrawn(cardIndex)) {
            console.log("Card " + cardIndex + " QRNG Success!");
            cb(null, cardIndex);
          } else {
            // Card already drawn; retry
            getData(arrDigits, isAlreadyDrawn, cb);
          }
          return;
        }
      }

      console.log("Pseudo-random fallback");
      fallbackRandom(arrDigits, isAlreadyDrawn, cb);
    })
    .fail(function() {
      console.warn("QRNG proxy unreachable; falling back to local math random.");
      fallbackRandom(arrDigits, isAlreadyDrawn, cb);
    });
}

function fallbackRandom(arrDigits, isAlreadyDrawn, cb) {
  function randomIntFromInterval(min, max) {
    return Math.floor(Math.random() * (max - min + 1) + min);
  }

  const rndInt = randomIntFromInterval(0, 76);
  if (!isAlreadyDrawn(rndInt)) {
    cb(null, rndInt);
  } else {
    fallbackRandom(arrDigits, isAlreadyDrawn, cb);
  }
}
