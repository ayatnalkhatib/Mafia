

import { db } from "./firebase-config.js";

import {
  ref,
  set,
  get,
  update,
  onValue,
  push,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const $ = (id) => document.getElementById(id);

// STORYLINES

const storylines = {
  story1: {
    title: "Hogwarts Under Shadow",

    intro: "Welcome, students, to another magical term at Hogwarts! I'm Albus, Head of the Wizards' Room. This year's competition for the Wizard's Cup promises to be intense. Before we begin, kindly introduce yourselves — just your name and a fun fact (but don't reveal your role!).",

    nightBegins: "The stars shine over the castle as everyone returns to their dormitories. The halls of Hogwarts fall silent…",

    mafiaWake: "The Shadow, wake up. You belong to a secret group seeking to take control of Hogwarts from the shadows. Work together and select one target for tonight. Keep it quiet. Hogwarts is always listening... Now, The Shadow — return to your chambers.",

    doctorWake: "Healer, awaken. Someone's life may be in danger. Use your knowledge of protective charms to shield a student tonight. You may choose yourself — but choose wisely. Thank you, Healer. Please return to your dormitory.",

    policeWake: "Guard, awaken. Dark activity stirs in Hogwarts. Use your enchanted tools to investigate one student quietly. We'll let you know if you've sensed hidden allegiance. Thank you. Please return to your office quietly.",

    morning: "A new day dawns over Hogwarts. Strange things may have happened overnight… everyone, gather in the Great Hall.",

    deathMessages: [
      "{playerName} was found unconscious near the Forbidden Forest. A duel gone wrong, perhaps?",
      "The Whomping Willow thrashed violently last night — and sadly, {playerName} was caught in its path.",
      "A broken wand and a scorch mark were all that remained where {playerName} was last seen.",
      "{playerName} never returned from Astronomy class… only their bag was found on the tower steps.",
      "{playerName} left for a late-night broom ride and vanished into the clouds.",
      "Hagrid's dog, Fang, barked all night — he was guarding something… it was {playerName}'s scarf.",
      "An enchanted message was found: 'One has fallen.' Sadly, it was {playerName}.",
      "The Marauder's Map lost a dot. {playerName} is missing — and presumed out of the game."
    ],

    noDeath: "Excellent news! The school is safe tonight thanks to quick thinking and well-placed protective charms.",

    votingPrompt: "Now it's time to discuss. Who among us is hiding secrets? You have 5 minutes to share suspicions and cast your votes. Trust your instincts — but remember, mistakes can cost us friends.",

    votedWasMafia: "Bravo! We've caught a secret saboteur — {playerName} was working against Hogwarts all along!",

    votedNotMafia: "Oh no… {playerName} was not working against us. We've lost one of our own.",

    mafiaWinMsg: "The secret group has overpowered the guardians of Hogwarts. The castle has fallen into unrest… and the Wizard's Cup is lost to darkness.",

    villagerWinMsg: "Hogwarts stands strong! Thanks to your courage and teamwork, those working in the shadows have been uncovered and expelled. Peace returns to the castle."
  }
};

// FIREBASE PLAYER AUTHENTICATION

const auth = getAuth();

let playerId = null;

const authReady = new Promise((resolve, reject) => {

  let unsubscribe = () => {};

  unsubscribe = onAuthStateChanged(
    auth,

    async (user) => {
      unsubscribe();

      try {
        if (!user) {
          const result = await signInAnonymously(auth);
          user = result.user;
        }

        playerId = user.uid;

        console.log("Player authenticated:", playerId);

        resolve(playerId);

      } catch (error) {
        console.error("Authentication failed:", error);
        reject(error);
      }
    },

    (error) => {
      unsubscribe();
      reject(error);
    }
  );
});

authReady.catch((error) => {
  console.error("Firebase authentication error:", error);
});

function generateName() {
  const names = [
    "Mystic",
    "Shadow",
    "Aurora",
    "Crimson",
    "Blaze",
    "Twilight",
    "Stellar",
    "Enchanted",
    "Phoenix",
    "Luminous"
  ];

  const randomName =
    names[Math.floor(Math.random() * names.length)];

  const number =
    Math.floor(1000 + Math.random() * 9000);

  return randomName + number;
}


function loadName() {
  let name = localStorage.getItem("playerName");

  if (!name) {
    name = generateName();
    localStorage.setItem("playerName", name);
  }

  return name;
}


function saveName(name) {
  localStorage.setItem("playerName", name);
}


// GAME STATE

let currentRoomCode = null;
let currentRoom = null;
let myRole = null;
let isHost = false;

let roomListener = null;
let roleListener = null;
let resultListener = null;

let processing = false;
let lastPhase = null;
let currentInvestigation = null;

const roomPath = (path) => ref(db, path);


function getStory() {
  return storylines[currentRoom?.storyline || "story1"];
}


function livingPlayers() {
  return Object.entries(currentRoom?.players || {})
    .filter(([, player]) => player.alive);
}


function getPlayerName(id) {
  return currentRoom?.players?.[id]?.name ||
    "Unknown Player";
}


function timeRemaining() {
  return Math.max(
    0,
    (currentRoom?.deadline || 0) - Date.now()
  );
}


// GAME SOUND EFFECTS


const gameSounds = {
  opening: new Audio("assets/sounds/night-horror.mp3"),
  night: new Audio("assets/sounds/night-horror.mp3"),
  morning: new Audio("assets/sounds/morning.mp3"),
  vote: new Audio("assets/sounds/voting.wav"),
  finished: new Audio("assets/sounds/winner.mp3")
};

// Sound settings
let soundEnabled = false;
let currentSoundPhase = "opening";

// Opening music repeats
gameSounds.opening.loop = true;

// Set volume
Object.values(gameSounds).forEach((sound) => {
  sound.volume = 0.3;
  sound.preload = "auto";
});

// Stop all sounds
function stopGameSounds() {
  Object.values(gameSounds).forEach((sound) => {
    sound.pause();
    sound.currentTime = 0;
  });
}

// Play the sound for the current game phase
function playGameSound(phase) {
  currentSoundPhase = phase;

  stopGameSounds();

  if (!soundEnabled) return;

  const sound = gameSounds[phase];

  if (!sound) return;

  sound.play().catch((error) => {
    console.log("Audio playback unavailable:", error.message);
  });
}

// Update the sound button
function updateSoundButton() {
  const button = document.getElementById("soundToggle");

  if (!button) return;

  button.textContent = soundEnabled
    ? "🔊 Sound On"
    : "🔇 Sound Off";

  button.setAttribute("aria-pressed", String(soundEnabled));
}

// Turn sound on or off
function toggleGameSound() {
  soundEnabled = !soundEnabled;

  updateSoundButton();

  if (soundEnabled) {
    playGameSound(currentRoom?.phase || "opening");
  } else {
    stopGameSounds();
  }
}

// Set up sound controls when the page loads
document.addEventListener("DOMContentLoaded", () => {
  const soundButton = document.getElementById("soundToggle");

  if (soundButton) {
    soundButton.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleGameSound();
    });
  }

  updateSoundButton();

  // Try playing opening music automatically.
  gameSounds.opening.play()
    .then(() => {
      soundEnabled = true;
      currentSoundPhase = "opening";
      updateSoundButton();
    })
    .catch(() => {
      // Some browsers require user interaction first.
      console.log("Opening music waiting for user interaction.");

      soundEnabled = false;
      updateSoundButton();
    });
});

// ROLE ASSIGNMENT

function buildRoleList(numberOfPlayers) {
  const mafiaCount = Math.max(
    1,
    Math.floor(numberOfPlayers / 4)
  );

  const roles = [];

  for (let i = 0; i < mafiaCount; i++) {
    roles.push("The Shadow");
  }

  roles.push("Healer");
  roles.push("Guard");

  while (roles.length < numberOfPlayers) {
    roles.push("Wizard");
  }

  return shuffleArray(roles);
}


function shuffleArray(array) {
  const shuffled = [...array];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [shuffled[i], shuffled[j]] = [
      shuffled[j],
      shuffled[i]
    ];
  }

  return shuffled;
}


// SCREEN HELPERS

function createElement(tag, text, className) {
  const element = document.createElement(tag);

  if (text !== undefined) {
    element.textContent = text;
  }

  if (className) {
    element.className = className;
  }

  return element;
}


function addElement(parent, tag, text, className) {
  const element = createElement(
    tag,
    text,
    className
  );

  parent.appendChild(element);

  return element;
}


function createButton(parent, text, callback) {
  const button = addElement(
    parent,
    "button",
    text,
    "targetbtn"
  );

  button.type = "button";
  button.addEventListener("click", callback);

  return button;
}



// CREATE GAME

async function createGame() {

  try {
  await authReady;
} catch (error) {
  alert("Could not authenticate player: " + error.message);
  return;
}

  console.log("Create Game button clicked!");

  const gameType = document.querySelector(
    'input[name="gameType"]:checked'
  )?.value;

  const numPlayers = Number(
    $("howmanyplayers").value
  );

  const storyline = document.querySelector(
    'input[name="storyline"]:checked'
  )?.value;

  const codeInput = $("createcode");

  let roomCode =
    codeInput.value.trim().toUpperCase();

  if (!gameType) {
    alert("Please choose Public or Private.");
    return;
  }

  if (
    !Number.isInteger(numPlayers) ||
    numPlayers < 7 ||
    numPlayers > 20
  ) {
    alert("Please choose between 7 and 20 players.");
    return;
  }

  if (!storyline) {
    alert("Please select a storyline.");
    return;
  }

  if (!roomCode) {
    roomCode = Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase();

    codeInput.value = roomCode;
  }

  const button = $("createButton");

  button.disabled = true;
  button.textContent = "Creating Room...";

  try {
    const result = await runTransaction(
      roomPath(`rooms/${roomCode}`),

      (existingRoom) => {
        if (existingRoom !== null) {
          return;
        }

        return {
          host: playerId,
          gameType,
          numPlayers,
          storyline,
          phase: "lobby",
          round: 0,

          players: {
            [playerId]: {
              name: loadName(),
              alive: true
            }
          }
        };
      },

      { applyLocally: false }
    );

    if (!result.committed) {
      alert(
        "Room code already exists. Please try again."
      );
      return;
    }

    console.log("Room successfully created:", roomCode);

    // Add public games to the public room list
    if (gameType === "public") {
      await set(
        ref(db, `publicRooms/${roomCode}`),
        {
          host: playerId,
          createdAt: Date.now()
        }
      );
    }

    connectToRoom(roomCode);


  } catch (error) {
    console.error(
      "Firebase room creation error:",
      error
    );

    alert(
      "Could not create room.\n\n" +
      error.message
    );

  } finally {
    button.disabled = false;
    button.textContent = "Create Game";
  }
}


// JOIN GAME

async function joinGame(roomCode) {
  try {
    await authReady;

    roomCode = roomCode.trim().toUpperCase();

    if (!/^[A-Z0-9]{6}$/.test(roomCode)) {
      alert("Please enter a valid 6-character room code.");
      return;
    }

    const roomRef = ref(db, `rooms/${roomCode}`);

    const snapshot = await get(roomRef);

    if (!snapshot.exists()) {
      alert("Room not found. Check your room code.");
      return;
    }

    const room = snapshot.val();

    if (room.phase !== "lobby") {
      alert("This game has already started.");
      return;
    }

    const players = room.players || {};
    const playerCount = Object.keys(players).length;

    if (
      playerCount >= room.numPlayers &&
      !players[playerId]
    ) {
      alert("This room is full.");
      return;
    }

    await set(
      ref(db, `rooms/${roomCode}/players/${playerId}`),
      {
        name: loadName(),
        alive: true
      }
    );

    console.log("Successfully joined room:", roomCode);

    connectToRoom(roomCode);

  } catch (error) {
    console.error("Join game error:", error);
    alert("Could not join room: " + error.message);
  }
}


// CONNECT TO FIREBASE ROOM

function disconnectListeners() {
  if (roomListener) roomListener();
  if (roleListener) roleListener();
  if (resultListener) resultListener();

  roomListener = null;
  roleListener = null;
  resultListener = null;
}


function connectToRoom(roomCode) {
  disconnectListeners();

  currentRoomCode = roomCode;
  currentRoom = null;
  myRole = null;
  lastPhase = null;
  currentInvestigation = null;

  roomListener = onValue(
    roomPath(`rooms/${roomCode}`),

    (snapshot) => {
      const room = snapshot.val();

      if (!room) {
        alert("This room no longer exists.");
        disconnectListeners();
        currentRoomCode = null;
        currentRoom = null;
        hidesection("opening");
        return;
      }

      const previousPhase = currentRoom?.phase;

      currentRoom = room;
      isHost = room.host === playerId;

      if (
        previousPhase !== room.phase ||
        room.phase === "lobby" ||
        room.phase === "discussion"
      ) {
        renderGame();
      }
    },

    (error) => {
      console.error("Room listener error:", error);
      alert("Could not load room: " + error.message);
    }
  );

  roleListener = onValue(
    roomPath(
      `roles/${roomCode}/${playerId}`
    ),

    (snapshot) => {
      myRole = snapshot.val();

      if (currentRoom?.phase === "reveal") {
        renderGame();
      }
    },

    (error) => {
      console.error("Role listener error:", error);
    }
  );

  resultListener = onValue(
    roomPath(
      `results/${roomCode}/${playerId}`
    ),

    (snapshot) => {
      currentInvestigation = snapshot.val();

      if (currentRoom?.phase === "morning") {
        renderMorning();
      }
    },

    (error) => {
      console.error(
        "Investigation listener error:",
        error
      );
    }
  );
}


// WAITING ROOM

function renderLobby() {
  hidesection("lobby");

  $("createcode").value = currentRoomCode;

  if (document.activeElement !== $("name")) {
    $("name").value = loadName();
  }

  const playerList = $("playerList");

  playerList.innerHTML = "";

  Object.entries(
    currentRoom.players || {}
  ).forEach(([id, player]) => {
    const item = document.createElement("li");

    item.textContent =
      player.name +
      (id === currentRoom.host ? " (Host)" : "");

    playerList.appendChild(item);
  });

  const playerCount = Object.keys(
    currentRoom.players || {}
  ).length;

  let lobbyStatus = $("lobbyStatus");

  if (!lobbyStatus) {
    lobbyStatus = document.createElement("p");

    lobbyStatus.id = "lobbyStatus";

    playerList.insertAdjacentElement(
      "afterend",
      lobbyStatus
    );
  }

  lobbyStatus.textContent =
    `${playerCount} / ${currentRoom.numPlayers} players joined`;

  $("startGameBtn").style.display =
    isHost ? "block" : "none";
}


// START GAME

async function startGame() {
  if (!isHost) {
    alert("Only the host can start the game.");
    return;
  }

  if (currentRoom.phase !== "lobby") return;

  const players = Object.keys(
    currentRoom.players || {}
  );

  if (players.length < 7) {
    alert("At least 7 players are needed.");
    return;
  }

  const roles = buildRoleList(players.length);

  const updates = {};

  players.forEach((id, index) => {
    updates[
      `roles/${currentRoomCode}/${id}`
    ] = roles[index];

    updates[
      `rooms/${currentRoomCode}/players/${id}/alive`
    ] = true;
  });

  updates[
    `rooms/${currentRoomCode}/phase`
  ] = "reveal";

  updates[
    `rooms/${currentRoomCode}/round`
  ] = 1;

  updates[
    `rooms/${currentRoomCode}/deadline`
  ] = Date.now() + 10000;

  try {
    await update(ref(db), updates);

  } catch (error) {
    console.error("Start game error:", error);

    alert(
      "Could not start the game.\n\n" +
      error.message
    );
  }
}


// ROLE REVEAL

function renderRoleReveal() {
  hidesection("showtime");

  const story = getStory();

  $("storylineDisplay").textContent =
    story.title;

  $("gameMessage").textContent =
    story.intro;

  $("playerRole").textContent =
    myRole || "Loading your role...";
}


// PLAYER TARGET SELECTION

function renderTargets(
  container,
  destination,
  allowSelf,
  excludedIds = []
) {
  const list = addElement(
    container,
    "div",
    undefined,
    "targetlist"
  );

  livingPlayers()
    .filter(([id]) => {
      if (!allowSelf && id === playerId) {
        return false;
      }

      return !excludedIds.includes(id);
    })

    .forEach(([id, player]) => {
      createButton(
        list,
        player.name,

        async () => {
          try {
            await set(
              roomPath(destination),
              id
            );

            list.querySelectorAll(
              "button"
            ).forEach((button) => {
              button.disabled = true;
            });

            addElement(
              container,
              "p",
              "Your choice has been submitted."
            );

          } catch (error) {
            console.error(
              "Target selection error:",
              error
            );

            alert(
              "Could not submit your choice."
            );
          }
        }
      );
    });
}


// NIGHT

function renderNight() {
  hidesection("gamestart");

  const container = $("gamestart");
  const story = getStory();

  container.innerHTML = "";

  addElement(
    container,
    "h2",
    `Night ${currentRoom.round}`
  );

  if (currentRoom.announcement) {
    addElement(
      container,
      "p",
      currentRoom.announcement,
      "nightresult"
    );
  }

  addElement(
    container,
    "p",
    story.nightBegins
  );

  const me =
    currentRoom.players?.[playerId];

  if (!me?.alive) {
    addElement(
      container,
      "p",
      "You have been eliminated. Wait for the next round."
    );

    return;
  }

  const base =
    `actions/${currentRoomCode}/${currentRoom.round}`;

  if (myRole === "The Shadow") {
    addElement(
      container,
      "p",
      story.mafiaWake
    );

    // Do not allow Shadows to target other Shadows.
    // The host resolves the final target.
    addElement(
      container,
      "p",
      "Choose a player you suspect is not part of The Shadow."
    );

    renderTargets(
      container,
      `${base}/shadow/${playerId}`,
      false
    );
  }

  else if (myRole === "Healer") {
    addElement(
      container,
      "p",
      story.doctorWake
    );

    renderTargets(
      container,
      `${base}/healer/${playerId}`,
      true
    );
  }

  else if (myRole === "Guard") {
    addElement(
      container,
      "p",
      story.policeWake
    );

    renderTargets(
      container,
      `${base}/guard/${playerId}`,
      false
    );
  }

  else {
    addElement(
      container,
      "p",
      "You are a Wizard. Close your eyes and wait for morning."
    );
  }
}


// WINNER CHECK

function checkWinner(roles, players) {
  const living = Object.keys(players).filter(
    (id) => players[id].alive
  );

  const mafiaCount = living.filter(
    (id) => roles[id] === "The Shadow"
  ).length;

  const wizardCount =
    living.length - mafiaCount;

  if (mafiaCount === 0) {
    return "wizard";
  }

  if (mafiaCount >= wizardCount) {
    return "mafia";
  }

  return null;
}


// RESOLVE NIGHT

async function resolveNight() {
  if (processing) return;

  processing = true;

  try {
    const round = currentRoom.round;

    const [rolesSnapshot, actionsSnapshot] =
      await Promise.all([
        get(roomPath(
          `roles/${currentRoomCode}`
        )),

        get(roomPath(
          `actions/${currentRoomCode}/${round}`
        ))
      ]);

    const roles = rolesSnapshot.val() || {};
    const actions = actionsSnapshot.val() || {};

    const living =
      livingPlayers().map(([id]) => id);

    const shadows = living.filter(
      (id) => roles[id] === "The Shadow"
    );

    const healer = living.find(
      (id) => roles[id] === "Healer"
    );

    const guard = living.find(
      (id) => roles[id] === "Guard"
    );

    const ready =
      shadows.every(
        (id) => actions.shadow?.[id]
      ) &&
      (!healer || actions.healer?.[healer]) &&
      (!guard || actions.guard?.[guard]);

    if (!ready && timeRemaining() > 0) {
      return;
    }

    const votes = {};

    shadows.forEach((id) => {
      const target =
        actions.shadow?.[id];

      if (
        living.includes(target) &&
        !shadows.includes(target)
      ) {
        votes[target] =
          (votes[target] || 0) + 1;
      }
    });

    const maxVotes = Math.max(
      0,
      ...Object.values(votes)
    );

    const candidates = Object.keys(votes)
      .filter((id) => votes[id] === maxVotes);

    const victim = candidates.length
      ? candidates[
          Math.floor(Math.random() * candidates.length)
        ]
      : null;

    const protectedPlayer = healer
      ? actions.healer?.[healer]
      : null;

    const eliminated =
      victim && victim !== protectedPlayer
        ? victim
        : null;

    const players =
      structuredClone(currentRoom.players);

    const updates = {};

    if (eliminated) {
      players[eliminated].alive = false;

      updates[
        `rooms/${currentRoomCode}/players/${eliminated}/alive`
      ] = false;
    }

    if (
      guard &&
      living.includes(actions.guard?.[guard])
    ) {
      const suspect =
        actions.guard[guard];

      const verdict =
        roles[suspect] === "The Shadow"
          ? "IS"
          : "is NOT";

      updates[
        `results/${currentRoomCode}/${guard}`
      ] =
        `${getPlayerName(suspect)} ${verdict} The Shadow.`;
    }

    const story = getStory();

    const deathMessage = eliminated
      ? story.deathMessages[
          Math.floor(
            Math.random() *
            story.deathMessages.length
          )
        ].replace(
          "{playerName}",
          getPlayerName(eliminated)
        )
      : story.noDeath;

    const winner =
      checkWinner(roles, players);

    updates[
      `rooms/${currentRoomCode}/announcement`
    ] = deathMessage;

    updates[
      `rooms/${currentRoomCode}/winner`
    ] = winner;

    updates[
      `rooms/${currentRoomCode}/phase`
    ] = winner ? "finished" : "morning";

    updates[
      `rooms/${currentRoomCode}/deadline`
    ] = Date.now() + 12000;

    await update(ref(db), updates);

  } catch (error) {
    console.error(
      "Night resolution error:",
      error
    );

  } finally {
    processing = false;
  }
}


// MORNING

function renderMorning() {
  hidesection("gamestart");

  const container = $("gamestart");
  const story = getStory();

  container.innerHTML = "";

  addElement(
    container,
    "h2",
    "Morning"
  );

  addElement(
    container,
    "p",
    story.morning
  );

  addElement(
    container,
    "p",
    currentRoom.announcement || story.noDeath
  );

  if (currentInvestigation) {
    addElement(
      container,
      "p",
      currentInvestigation,
      "nightresult"
    );
  }
}

// DISCUSSION ROOM

function renderDiscussion() {
  hidesection("gametime");

  const story = getStory();

  $("gametime").querySelector("h2").textContent =
    story.votingPrompt;

  let chatFeed = $("chatFeed");

  if (!chatFeed) {
    chatFeed = document.createElement("div");
    chatFeed.id = "chatFeed";

    $("chatboxes").prepend(chatFeed);
  }

  chatFeed.innerHTML = "";

  Object.values(
    currentRoom.chat || {}
  ).slice(-80).forEach((message) => {
    addElement(
      chatFeed,
      "p",
      `${message.name}: ${message.text}`
    );
  });

  const canChat =
    currentRoom.phase === "discussion" &&
    currentRoom.players?.[playerId]?.alive;

  $("chat-input").disabled = !canChat;

  $("playerschatform")
    .querySelector("button").disabled = !canChat;
}

// VOTING

function renderVoting() {
  hidesection("voting");

  const container = $("voting");

  container.innerHTML = "";

  addElement(
    container,
    "h2",
    "Time to Vote"
  );

  addElement(
    container,
    "p",
    "Choose the player you believe belongs to The Shadow."
  );

  if (!currentRoom.players?.[playerId]?.alive) {
    addElement(
      container,
      "p",
      "You have been eliminated and cannot vote."
    );

    return;
  }

  renderTargets(
    container,
    `votes/${currentRoomCode}/${currentRoom.round}/${playerId}`,
    false
  );
}


// RESOLVE VOTING

async function resolveVoting() {
  if (processing) return;

  processing = true;

  try {
    const [rolesSnapshot, votesSnapshot] =
      await Promise.all([
        get(roomPath(
          `roles/${currentRoomCode}`
        )),

        get(roomPath(
          `votes/${currentRoomCode}/${currentRoom.round}`
        ))
      ]);

    const roles = rolesSnapshot.val() || {};
    const votes = votesSnapshot.val() || {};

    const living =
      livingPlayers().map(([id]) => id);

    const submitted = living.filter(
      (id) => votes[id]
    ).length;

    if (
      submitted < living.length &&
      timeRemaining() > 0
    ) {
      return;
    }

    const tally = {};

    living.forEach((id) => {
      const target = votes[id];

      if (
        living.includes(target) &&
        target !== id
      ) {
        tally[target] =
          (tally[target] || 0) + 1;
      }
    });

    const maxVotes = Math.max(
      0,
      ...Object.values(tally)
    );

    const leaders = Object.keys(tally)
      .filter((id) => tally[id] === maxVotes);

    const eliminated =
      leaders.length === 1
        ? leaders[0]
        : null;

    const players =
      structuredClone(currentRoom.players);

    const updates = {};

    if (eliminated) {
      players[eliminated].alive = false;

      updates[
        `rooms/${currentRoomCode}/players/${eliminated}/alive`
      ] = false;
    }

    const winner =
      checkWinner(roles, players);

    const story = getStory();

    let announcement =
      "The vote ended in a tie. Nobody was eliminated.";

    if (eliminated) {
      const message =
        roles[eliminated] === "The Shadow"
          ? story.votedWasMafia
          : story.votedNotMafia;

      announcement = message.replace(
        "{playerName}",
        getPlayerName(eliminated)
      );
    }

    updates[
      `rooms/${currentRoomCode}/announcement`
    ] = announcement;

    updates[
      `rooms/${currentRoomCode}/winner`
    ] = winner;

    updates[
      `rooms/${currentRoomCode}/phase`
    ] = winner ? "finished" : "night";

    updates[
      `rooms/${currentRoomCode}/round`
    ] = currentRoom.round + 1;

    updates[
      `rooms/${currentRoomCode}/deadline`
    ] = Date.now() + 90000;

    await update(ref(db), updates);

  } catch (error) {
    console.error(
      "Voting error:",
      error
    );

  } finally {
    processing = false;
  }
}


// WINNERS


function renderWinners() {
  hidesection("winners");

  const story = getStory();

  $("announcewinners").textContent =
    currentRoom.winner === "mafia"
      ? story.mafiaWinMsg
      : story.villagerWinMsg;
}

// GAME SCREEN CONTROLLER

function renderGame() {
  if (!currentRoom) return;

  const phase = currentRoom.phase;

  if (lastPhase !== phase) {
    playGameSound(phase);
  }

  if (phase === "lobby") {
    renderLobby();
  }

  else if (phase === "reveal") {
    renderRoleReveal();
  }

  else if (phase === "night") {
    renderNight();
  }

  else if (phase === "morning") {
    renderMorning();
  }

  else if (phase === "discussion") {
    renderDiscussion();
  }

  else if (phase === "vote") {
    renderVoting();
  }

  else if (phase === "finished") {
    renderWinners();
  }

  lastPhase = phase;
}


// AUTOMATIC GAME PROGRESSION

async function advancePhase(phase, duration) {
  if (!isHost || processing) return;

  processing = true;

  try {
    await update(
      roomPath(
        `rooms/${currentRoomCode}`
      ),

      {
        phase,
        deadline: Date.now() + duration
      }
    );

  } catch (error) {
    console.error(
      "Phase transition error:",
      error
    );

  } finally {
    processing = false;
  }
}


async function hostGameLoop() {
  if (
    !isHost ||
    !currentRoom ||
    processing
  ) {
    return;
  }

  const phase = currentRoom.phase;

  if (
    phase === "reveal" &&
    timeRemaining() === 0
  ) {
    await advancePhase("night", 90000);
  }

  else if (phase === "night") {
    await resolveNight();
  }

  else if (
    phase === "morning" &&
    timeRemaining() === 0
  ) {
    await advancePhase("discussion", 60000);
  }

  else if (
    phase === "discussion" &&
    timeRemaining() === 0
  ) {
    await advancePhase("vote", 60000);
  }

  else if (phase === "vote") {
    await resolveVoting();
  }
}

// BUTTONS AND FORMS

document.addEventListener("DOMContentLoaded", () => {

  console.log("Mafia Game JavaScript loaded!");

  $("name").value = loadName();


  // USERNAME

  $("name").addEventListener(
    "change",

    async () => {
      const name =
        $("name").value.trim().slice(0, 24);

      if (!name) return;

      saveName(name);

      if (
        currentRoomCode &&
        currentRoom?.phase === "lobby"
      ) {
        try {
          await update(
            roomPath(
              `rooms/${currentRoomCode}/players/${playerId}`
            ),

            { name }
          );

        } catch (error) {
          console.error(
            "Username update error:",
            error
          );
        }
      }
    }
  );


  // CREATE GAME

  $("createButton").addEventListener(
    "click",
    createGame
  );


  // JOIN PRIVATE GAME

  $("privateForm").addEventListener(
    "submit",

    (event) => {
      event.preventDefault();

      joinGame($("roomcode").value);
    }
  );


  // JOIN PUBLIC GAME

  // =====================================================
// JOIN PUBLIC GAME
// =====================================================

const publicButton = createButton(
  $("public"),
  "Find Public Game",

  async () => {
    try {
      await authReady;

      const snapshot = await get(
        ref(db, "publicRooms")
      );

      const publicRooms = snapshot.val() || {};

      const roomCodes = Object.keys(publicRooms);

      if (roomCodes.length === 0) {
        alert("No public games are available.");
        return;
      }

      for (const roomCode of roomCodes) {
        const roomSnapshot = await get(
          ref(db, `rooms/${roomCode}`)
        );

        if (!roomSnapshot.exists()) {
          continue;
        }

        const room = roomSnapshot.val();

        const playerCount = Object.keys(
          room.players || {}
        ).length;

        if (
          room.gameType === "public" &&
          room.phase === "lobby" &&
          playerCount < room.numPlayers
        ) {
          await joinGame(roomCode);
          return;
        }
      }

      alert("No available public games found.");

    } catch (error) {
      console.error("Public game error:", error);
      alert("Could not find a public game: " + error.message);
    }
  }
);

publicButton.id = "joinPublicBtn";

  // START GAME

  $("startGameBtn").addEventListener(
    "click",
    startGame
  );


  // DISCUSSION CHAT

  $("playerschatform").addEventListener(
    "submit",

    async (event) => {
      event.preventDefault();

      if (
        currentRoom?.phase !== "discussion" ||
        !currentRoom.players?.[playerId]?.alive
      ) {
        return;
      }

      const input = $("chat-input");

      const message =
        input.value.trim().slice(0, 250);

      if (!message) return;

      try {
        await set(
          push(
            roomPath(
              `rooms/${currentRoomCode}/chat`
            )
          ),

          {
            name: getPlayerName(playerId),
            text: message
          }
        );

        input.value = "";

      } catch (error) {
        console.error(
          "Chat error:",
          error
        );

        alert(
          "Could not send your message."
        );
      }
    }
  );

  // PLAY AGAIN

  $("playagain").addEventListener(
    "click",

    async () => {
      if (!isHost) {
        alert(
          "Only the host can restart the game."
        );

        return;
      }

      const updates = {};

      Object.keys(
        currentRoom.players || {}
      ).forEach((id) => {
        updates[
          `rooms/${currentRoomCode}/players/${id}/alive`
        ] = true;
      });

      updates[
        `rooms/${currentRoomCode}/phase`
      ] = "lobby";

      updates[
        `rooms/${currentRoomCode}/winner`
      ] = null;

      updates[
        `rooms/${currentRoomCode}/chat`
      ] = null;

      updates[
        `rooms/${currentRoomCode}/announcement`
      ] = null;

      try {
        await update(ref(db), updates);

      } catch (error) {
        console.error(
          "Restart error:",
          error
        );
      }
    }
  );


  // LEAVE GAME

  $("leave").addEventListener(
    "click",

    () => {
      disconnectListeners();

      currentRoomCode = null;
      currentRoom = null;
      myRole = null;
      isHost = false;
      lastPhase = null;

      stopGameSounds();

      hidesection("opening");
    }
  );


  // AUTOMATIC ROUND CONTROLLER

  setInterval(
    hostGameLoop,
    1200
  );

});