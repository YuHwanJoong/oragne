import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, doc, addDoc, onSnapshot, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
const app=initializeApp({apiKey:"AIzaSyAumcY5rCTTte9KHLAq2-t_Y5DA9xsjIn0",authDomain:"orange-match.firebaseapp.com",projectId:"orange-match",storageBucket:"orange-match.firebasestorage.app",messagingSenderId:"388041091157",appId:"1:388041091157:web:f2488461f9ddd9e1e20cdc"});
const auth=getAuth(app), db=getFirestore(app);

const $ = id => document.getElementById(id);

// 기본 해시태그
const PRESET_TAGS = [
    "기캐제구커",
    "기인",
    "캐니언",
    "제카",
    "구마유시",
    "커리어",
    "훌페스"
];

// 게시판 카테고리
const CATEGORIES = [
    "전체",
    "자유",
    "경기 이야기",
    "직관",
    "질문",
    "나눔"
];

let members = [], posts = [];
let uid = null, membersReady = false, postsReady = false;
const subscriptions = new Map();
const pendingLikes = new Set();
function report(error) { console.error(error); toast(error.code === 'permission-denied' ? '권한이 없거나 보안 규칙을 확인해야 해요.' : '연결 오류가 발생했어요. 다시 시도해 주세요.'); }
function ready() { if (uid && membersReady && postsReady) return true; toast('서버 연결을 확인해 주세요.'); return false; }
async function busy(form, task) {
 const button = form.querySelector('button[type="submit"]');
 if (button.disabled) return;
 button.disabled = true;
 try { await task(); } catch(e) { report(e); } finally { button.disabled = false; }
}


let selectedTags = [];
let activeFilter = "전체";
let boardFilter = "전체";
let currentMember = null;
let isDrawing = false;

let openedComments = new Set();

let toastTimer;
let sheetTimer;
let sheetFrame;
let deleteContext = null;
let previousFocus = null;



// 사용자 입력 보호
function escapeHTML(value) {

    const chars = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    };

    return String(value ?? "").replace(
        /[&<>"']/g,
        char => chars[char]
    );

}

// X 아이디 검사
function validUsername(username) {
    return /^[A-Za-z0-9_]{1,15}$/.test(username);
}

// 비밀번호 검사
function validPassword(password) {
    return /^\d{4}$/.test(password);
}

// 고유 ID
function makeId() {
    return Date.now().toString(36) +
        Math.random().toString(36).slice(2);
}

// 날짜 표시
function formatDate(value) {

    return new Date(value).toLocaleString("ko-KR", {
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });

}

// 하단 알림
function toast(message) {

    const element = $("toast");

    element.textContent = message;
    element.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        element.classList.remove("show");
    }, 2400);

}


// ===========================
// 페이지 이동
// ===========================

function showPage(page) {

    if (!["draw", "register", "board"].includes(page)) {
        return;
    }

    document.querySelectorAll(".page").forEach(section => {

        section.classList.toggle(
            "active",
            section.id === page
        );

    });

    document.querySelectorAll(".nav-btn").forEach(button => {

        button.classList.toggle(
            "active",
            button.dataset.page === page
        );

    });

    if (page === "draw") {
        renderFilters();
    }

    if (page === "board") {
        refreshBoard();
    }

    window.scrollTo(0, 0);

}

document.addEventListener("click", event => {

    const button = event.target.closest("[data-page]");

    if (button) {
        event.preventDefault();
        showPage(button.dataset.page);
    }

});



// ===========================
// 랜덤 뽑기 해시태그
// ===========================

let customFilterOpen = false;

// 대소문자 및 앞뒤 공백 통일
function normalizeTag(tag) {
    return String(tag ?? "")
        .trim()
        .replace(/^#+/, "")
        .toLowerCase();
}

// 해당 태그를 등록했는지 확인
function hasFilterTag(member, tag) {

    return (member.tags || []).some(
        item =>
            normalizeTag(item) === normalizeTag(tag)
    );

}

// 사용자 추가 태그 집계
function getCustomFilterTags() {

    const basicTags = new Set(
        ["전체", ...PRESET_TAGS].map(normalizeTag)
    );

    const tagMap = new Map();

    members.forEach(member => {

        const counted = new Set();

        (member.tags || []).forEach(rawTag => {

            const tag = String(rawTag)
                .trim()
                .replace(/^#+/, "");

            const key = normalizeTag(tag);

            if (
                !key ||
                basicTags.has(key) ||
                counted.has(key)
            ) return;

            counted.add(key);

            if (!tagMap.has(key)) {

                tagMap.set(key, {
                    tag: /^[a-zA-Z]+$/.test(tag)
                        ? tag.toUpperCase()
                        : tag,
                    count: 0
                });

            }

            tagMap.get(key).count++;

        });

    });

    return [...tagMap.values()].sort(
        (a, b) =>
            b.count - a.count ||
            a.tag.localeCompare(b.tag, "ko")
    );

}


// 태그 버튼 생성
function createFilterButton(tag, count = null) {

    const button = document.createElement("button");

    button.type = "button";

    const selected =
        normalizeTag(activeFilter) === normalizeTag(tag);

    button.className =
        "tag" + (selected ? " active" : "");

    button.setAttribute(
        "aria-pressed",
        String(selected)
    );

    const name = document.createElement("span");

    name.textContent = tag;

    button.appendChild(name);

    if (count !== null) {

        const number = document.createElement("span");

        number.className = "custom-tag-count";

        number.textContent = `${count}명`;

        button.appendChild(number);

    }

    button.addEventListener("click", () => {

        if (isDrawing) return;

        activeFilter = tag;

        resetDraw();
        renderFilters();

    });

    return button;

}


// 사용자 추가 태그 검색 결과
function renderCustomFilters() {

    const query = normalizeTag(
        $("customFilterSearch").value
    );

    const tags = getCustomFilterTags();

    const filtered = tags.filter(
        item =>
            normalizeTag(item.tag).includes(query)
    );

    $("customFilters").replaceChildren();

    filtered.forEach(item => {

        $("customFilters").appendChild(
            createFilterButton(item.tag, item.count)
        );

    });

    $("customFilterEmpty").hidden =
        filtered.length > 0;

}


// 전체 태그 화면 표시
function renderFilters() {

    const basicTags = ["전체", ...PRESET_TAGS];

    const customTags = getCustomFilterTags();

    const allTags = [
        ...basicTags,
        ...customTags.map(item => item.tag)
    ];

    const validTag = allTags.find(
        tag =>
            normalizeTag(tag) ===
            normalizeTag(activeFilter)
    );

    activeFilter = validTag || "전체";

    // 기본 태그
    $("filters").replaceChildren();

    basicTags.forEach(tag => {

        $("filters").appendChild(
            createFilterButton(tag)
        );

    });

    // 추가 태그 영역
    $("customFilterSection").hidden =
        customTags.length === 0;

    // 추가 태그가 선택된 경우 펼쳐두기
    if (
        customTags.some(
            item =>
                normalizeTag(item.tag) ===
                normalizeTag(activeFilter)
        )
    ) {

        customFilterOpen = true;

    }

    $("customFilterBody").hidden =
        !customFilterOpen;

    $("customFilterToggle").setAttribute(
        "aria-expanded",
        String(customFilterOpen)
    );

    $("customFilterTitle").textContent =
        `그 외 해시태그 (${customTags.length})`;

    renderCustomFilters();

    // 선택한 태그 등록 인원
    const count = activeFilter === "전체"
        ? members.length
        : members.filter(
            member => hasFilterTag(member, activeFilter)
        ).length;

    $("memberCount").textContent =
        `등록된 트친 ${count}명`;

}


// 추가 태그 펼치기 및 접기
$("customFilterToggle").addEventListener("click", () => {

    customFilterOpen = !customFilterOpen;

    $("customFilterBody").hidden =
        !customFilterOpen;

    $("customFilterToggle").setAttribute(
        "aria-expanded",
        String(customFilterOpen)
    );

});


// 태그 실시간 검색
$("customFilterSearch").addEventListener(
    "input",
    renderCustomFilters
);



// ===========================
// 랜덤 뽑기
// ===========================

function resetDraw() {

    currentMember = null;

    $("drawCard").className = "draw-card";

    $("drawCard").innerHTML = `
        <div class="avatar">?</div>
        <h2>여기서 한 명이 나와요</h2>
        <p>어떤 오렌지 친구를 만나게 될까요?</p>
    `;

    $("drawBtn").textContent = "랜덤으로 뽑기";
    $("resultActions").hidden = true;

}

function showResult(member) {

    currentMember = member;

    const tags = member.tags.map(tag => `
        <span class="tag active">
            #${escapeHTML(tag)}
        </span>
    `).join("");

    $("drawCard").className = "draw-card result-card";

    $("drawCard").innerHTML = `
        <div class="avatar">
            ${escapeHTML(member.username[0].toUpperCase())}
        </div>

        <span class="eyebrow">ORANGE FRIENDS</span>

        <h2 class="result-id">
            @${escapeHTML(member.username)}
        </h2>

        <div class="tags">
            ${tags}
        </div>

        <p class="result-bio">${escapeHTML(member.bio || "함께 응원해요!").trim()}</p>

        <a class="profile-link"
            href="https://x.com/${encodeURIComponent(member.username)}"
            target="_blank"
            rel="noopener noreferrer">
            X 프로필 보기 ↗
        </a>
    `;

    $("drawBtn").textContent = "다시 뽑기";
    $("resultActions").hidden = false;

}

$("drawBtn").addEventListener("click", () => {

    if (isDrawing || !ready()) return;

    let pool = activeFilter === "전체"
        ? [...members]
        : members.filter(member =>
            hasFilterTag(member, activeFilter)
        );

    pool = pool.filter(member => member.ownerId !== uid);

    if (pool.length === 0) {

        toast("아직 뽑을 수 있는 다른 트친이 없어요.");

        return;

    }

    if (pool.length > 1 && currentMember) {

        pool = pool.filter(member =>
            member.username !== currentMember.username
        );

    }

    isDrawing = true;

    $("drawBtn").disabled = true;
    $("drawBtn").textContent = "뽑는 중...";
    $("resultActions").hidden = true;

    $("drawCard").className = "draw-card shuffling";

    const animation = setInterval(() => {

        const random =
            pool[Math.floor(Math.random() * pool.length)];

        $("drawCard").innerHTML = `
            <div class="avatar">?</div>
            <h2>@${escapeHTML(random.username)}</h2>
            <p>오렌지 친구를 찾고 있어요...</p>
        `;

    }, 90);

    setTimeout(() => {

        clearInterval(animation);

        const available = pool.filter(candidate =>
            members.some(member =>
                member.username === candidate.username
            )
        );

        if (available.length > 0) {

            const result =
                available[Math.floor(Math.random() * available.length)];

            showResult(result);

        } else {

            resetDraw();

        }

        $("drawBtn").disabled = false;
        isDrawing = false;

    }, 1100);

});

// 카드 클릭 시 X 프로필 열기
$("drawCard").addEventListener("click", event => {

    if (event.target.closest("a")) return;
    if (!currentMember || isDrawing) return;

    window.open(
        `https://x.com/${encodeURIComponent(currentMember.username)}`,
        "_blank",
        "noopener,noreferrer"
    );

});


// ===========================
// 트친소 등록 태그
// ===========================

function renderRegisterTags() {

    $("presetTags").innerHTML = "";
    $("selectedTags").innerHTML = "";

    PRESET_TAGS.forEach(tag => {

        const button = document.createElement("button");

        button.type = "button";

        button.className =
            "tag" + (selectedTags.includes(tag) ? " active" : "");

        button.textContent = tag;

        button.addEventListener("click", () => {
            toggleTag(tag);
        });

        $("presetTags").appendChild(button);

    });

    selectedTags.forEach(tag => {

        const button = document.createElement("button");

        button.type = "button";
        button.className = "tag selected";
        button.textContent = `#${tag} ×`;

        button.addEventListener("click", () => {
            toggleTag(tag);
        });

        $("selectedTags").appendChild(button);

    });

    $("tagCount").textContent =
        `${selectedTags.length} / 3`;

}

function toggleTag(tag) {

    tag = tag.trim().replace(/^#+/, "");

    if (!tag) return;

    if (selectedTags.includes(tag)) {

        selectedTags =
            selectedTags.filter(item => item !== tag);

    } else {

        if (selectedTags.length >= 3) {

            toast("태그는 최대 3개까지 선택할 수 있어요.");

            return;

        }

        selectedTags.push(tag);

    }

    renderRegisterTags();

}

// 직접 태그 추가
$("addTag").addEventListener("click", () => {

    const tag = $("customTag").value
        .trim()
        .replace(/^#+/, "");

    if (!tag) return;

    if (tag === "전체") {
        toast("전체는 태그로 등록할 수 없어요.");
        return;
    }

    if (selectedTags.includes(tag)) {
        toast("이미 선택한 태그예요.");
        return;
    }

    if (selectedTags.length >= 3) {
        toast("태그는 최대 3개까지 선택할 수 있어요.");
        return;
    }

    toggleTag(tag);

    $("customTag").value = "";

});

$("customTag").addEventListener("keydown", event => {

    if (event.key === "Enter") {

        event.preventDefault();
        $("addTag").click();

    }

});

// 소개 글자 수
$("bio").addEventListener("input", () => {

    $("bioCount").textContent =
        `${$("bio").value.length} / 120`;

});


// ===========================
// 트친소 등록 및 수정
// ===========================

$("registerForm").addEventListener("submit", async event => {
 event.preventDefault(); if (!ready()) return;
 const username = $("username").value.trim().replace(/^@/, '').toLowerCase();
 const bio = $("bio").value.trim(), tags = [...selectedTags];
 if (!validUsername(username)) return toast('X 아이디를 정확하게 입력해 주세요.');
 await busy(event.target, async () => {
  const ref = doc(db, 'members', username);
  const updated = await runTransaction(db, async tx => {
   const old = await tx.get(ref);
   if (old.exists()) {
    if (old.data().ownerId !== uid) throw new Error('이미 등록된 아이디예요.');
    tx.update(ref, {tags,bio}); return true;
   }
   tx.set(ref, {username,tags,bio,ownerId:uid,createdAt:serverTimestamp()}); return false;
  }).catch(e => { if (e.message === '이미 등록된 아이디예요.') { toast(e.message); return null; } throw e; });
  if (updated === null) return;
  event.target.reset(); selectedTags=[]; renderRegisterTags(); $('bioCount').textContent='0 / 120'; activeFilter='전체'; resetDraw(); showPage('draw'); toast(updated ? '트친소가 수정되었습니다!' : '트친소가 등록되었습니다!');
 });
});

// ===========================
// 하단 삭제 팝업
// ===========================

function openDeleteSheet(type, postId = null, commentId = null) {

    clearTimeout(sheetTimer);
    cancelAnimationFrame(sheetFrame);

    previousFocus = document.activeElement;

    deleteContext = {
        type,
        postId,
        commentId
    };

    $("deleteForm").reset();

    $("deleteError").textContent = "";

    const isMember = type === "member";

   
$("deleteUsernameArea").hidden = !isMember;

const usernameInput = $("deleteUsername");

usernameInput.required = false;
usernameInput.value = "";

usernameInput.parentElement.hidden = true;

$("deleteUsernameArea")
    .querySelector("label").hidden = true;

// 기존 선택 목록 제거
$("deleteMemberList")?.remove();

const deleteSubmitButton =
    $("deleteForm").querySelector(
        'button[type="submit"]'
    );

deleteSubmitButton.disabled = false;

if (isMember) {

    const myMembers = members.filter(
        member => member.ownerId === uid
    );

    const list = document.createElement("div");

    list.id = "deleteMemberList";
    list.className = "delete-member-list";

    $("deleteUsernameArea").appendChild(list);

    deleteSubmitButton.disabled = true;

    if (myMembers.length === 0) {

        const message = document.createElement("p");

        message.className = "helper center";
        message.textContent =
            "이 브라우저에서 등록한 트친소가 없어요.";

        list.appendChild(message);

    }

    myMembers.forEach(member => {

        const button = document.createElement("button");

        button.type = "button";
        button.className = "delete-member-option";

        button.textContent = "@" + member.username;

        button.addEventListener("click", () => {

            list.querySelectorAll(".delete-member-option")
                .forEach(item => {

                    item.classList.remove("selected");

                    item.setAttribute(
                        "aria-pressed", "false"
                    );

                });

            button.classList.add("selected");

            button.setAttribute(
                "aria-pressed", "true"
            );

            usernameInput.value = member.username;

            deleteSubmitButton.disabled = false;

            $("deleteError").textContent = "";

        });

        button.setAttribute("aria-pressed", "false");

        list.appendChild(button);

    });

}


    if (type === "member") {

        $("deleteTitle").textContent =
            "내 트친소 삭제하기";

        $("deleteDescription").textContent =
            "삭제할 트친소를 선택해 주세요.";

        $("deleteNotice").textContent =
            "삭제된 트친소는 복구할 수 없어요.";

    } else if (type === "post") {

        $("deleteTitle").textContent =
            "게시글 삭제하기";

        $("deleteDescription").textContent =
            "본인이 작성한 게시글을 삭제할까요?";

        $("deleteNotice").textContent =
            "삭제된 게시글은 복구할 수 없어요.";

    } else {

        $("deleteTitle").textContent =
            "댓글 삭제하기";

        $("deleteDescription").textContent =
            "본인이 작성한 댓글을 삭제할까요?";

        $("deleteNotice").textContent =
            "삭제된 댓글은 복구할 수 없어요.";

    }

    const overlay = $("deleteOverlay");

    overlay.hidden = false;

    document.body.classList.add("sheet-open");

    // 팝업이 아래에서 올라오도록 처리
    void overlay.offsetWidth;

    sheetFrame = requestAnimationFrame(() => {

        overlay.classList.add("show");

        $("closeDeleteSheet").focus({
            preventScroll: true
        });

    });

}

// 팝업 닫기
function closeDeleteSheet() {

    const overlay = $("deleteOverlay");

    cancelAnimationFrame(sheetFrame);

    overlay.classList.remove("show");

    clearTimeout(sheetTimer);

    deleteContext = null;

    sheetTimer = setTimeout(() => {

        overlay.hidden = true;

        document.body.classList.remove("sheet-open");

        if (previousFocus && previousFocus.isConnected) {
            previousFocus.focus();
        }

    }, 300);

}

// 트친소 삭제 버튼
document.addEventListener("click", function(event) {
    if (event.target.closest("#deleteMember")) {
        event.preventDefault();
        openDeleteSheet("member");
    }
});

// 팝업 X 버튼
$("closeDeleteSheet").addEventListener(
    "click",
    closeDeleteSheet
);

// 취소 버튼
$("cancelDelete").addEventListener(
    "click",
    closeDeleteSheet
);

// 팝업 바깥 클릭
$("deleteOverlay").addEventListener("click", event => {

    if (event.target === $("deleteOverlay")) {

        closeDeleteSheet();

    }

});

// ESC로 닫기
document.addEventListener("keydown", event => {

    if ($("deleteOverlay").hidden) return;

    if (event.key === "Escape") {

        closeDeleteSheet();

    }

    // 팝업 내부에서 키보드 포커스 유지
    if (event.key === "Tab") {

        const focusable = [
            ...$("deleteOverlay").querySelectorAll(
                "button, input"
            )
        ].filter(element =>
            !element.disabled && element.offsetParent !== null
        );

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey &&
            document.activeElement === first) {

            event.preventDefault();
            last.focus();

        } else if (!event.shiftKey &&
            document.activeElement === last) {

            event.preventDefault();
            first.focus();

        }

    }

});


// ===========================
// 실제 삭제 처리
// ===========================

$("deleteForm").addEventListener("submit", async event => {
 event.preventDefault(); if (!deleteContext || !ready()) return;
 const ctx = {...deleteContext}; const error = $('deleteError'); error.textContent='';
 await busy(event.target, async () => {
  let ref;
  if (ctx.type === 'member') {
   const name = $('deleteUsername').value.trim().replace(/^@/,'').toLowerCase();
   if (!validUsername(name)) { error.textContent='X 아이디를 정확하게 입력해 주세요.'; return; }
   ref = doc(db,'members',name);
  } else if(ctx.type==='post') ref=doc(db,'posts',ctx.postId);
  else ref=doc(db,'posts',ctx.postId,'comments',ctx.commentId);
  try {
   await runTransaction(db, async tx => {
    const snap=await tx.get(ref);
    if (!snap.exists()) throw new Error('이미 삭제되었거나 찾을 수 없어요.');
    if (snap.data().ownerId!==uid) throw new Error('작성한 브라우저에서만 삭제할 수 있어요.');
    tx.delete(ref);
   });
  } catch(e) { error.textContent=e.code ? '삭제 권한 또는 연결을 확인해 주세요.' : e.message; return; }
  closeDeleteSheet(); toast('삭제되었습니다.');
 });
});

// ===========================
// ORANGE TALK 게시판
// ===========================

// 기존 페이지 이동 코드와의 호환용
// 카테고리 기능은 사용하지 않습니다.
function renderBoardFilters() {}


// 귀여운 오렌지 캐릭터
function orangeAvatar() {

    return `
        <div class="orange-avatar" aria-hidden="true">

            <svg viewBox="0 0 32 32">

                <path d="M16 8 Q16 3 24 4 Q23 11 16 8"
                    fill="#819b69"/>

                <path d="M16 10 L16 5"
                    stroke="#96714e"
                    stroke-width="1.7"
                    stroke-linecap="round"/>

                <circle cx="16" cy="18" r="10"
                    fill="#f47732"/>

                <path d="M9 14 Q11 10 14 11"
                    fill="none"
                    stroke="#ffb27d"
                    stroke-width="2"
                    stroke-linecap="round"/>

                <circle cx="12" cy="18" r="1.3"
                    fill="#7a482a"/>

                <circle cx="20" cy="18" r="1.3"
                    fill="#7a482a"/>

                <ellipse cx="10" cy="21"
                    rx="2.3" ry="1.2"
                    fill="#ffa584"/>

                <ellipse cx="22" cy="21"
                    rx="2.3" ry="1.2"
                    fill="#ffa584"/>

                <path d="M14 21 Q16 23.5 18 21"
                    fill="none"
                    stroke="#7a482a"
                    stroke-width="1.2"
                    stroke-linecap="round"/>

            </svg>

        </div>
    `;

}


// 하트 아이콘
function heartIcon() {

    return `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>
        </svg>
    `;

}


// 댓글 아이콘
function commentIcon() {

    return `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/>
        </svg>
    `;

}


// 삭제 아이콘
function trashIcon() {

    return `
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h16"/>
            <path d="M9 7V4h6v3"/>
            <path d="M6 7l1 14h10l1-14"/>
            <path d="M10 11v6M14 11v6"/>
        </svg>
    `;

}


// 잠금 아이콘
function lockIcon() {

    return `
        <svg viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            aria-hidden="true">

            <rect x="5" y="10"
                width="14" height="11" rx="3"/>

            <path d="M8 10V7a4 4 0 0 1 8 0v3"/>

        </svg>
    `;

}


// ===========================
// 작성 시간 표시
// ===========================

function relativeTime(value) {

    const timestamp = new Date(value).getTime();

    if (!Number.isFinite(timestamp)) {
        return "";
    }

    const seconds = Math.max(
        0,
        Math.floor((Date.now() - timestamp) / 1000)
    );

    if (seconds < 60) {
        return "방금 전";
    }

    const minutes = Math.floor(seconds / 60);

    if (minutes < 60) {
        return `${minutes}분 전`;
    }

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
        return `${hours}시간 전`;
    }

    const days = Math.floor(hours / 24);

    if (days < 7) {
        return `${days}일 전`;
    }

    return new Date(value).toLocaleDateString("ko-KR");

}


// 작성 시간 자동 업데이트
// 댓글 작성 중인 내용은 그대로 유지됩니다.

setInterval(() => {

    document.querySelectorAll(".talk-time[data-time]")
        .forEach(element => {

            element.textContent = relativeTime(
                Number(element.dataset.time)
            );

        });

}, 15000);


// ===========================
// 게시글 글자 수
// ===========================

$("postContent").addEventListener("input", () => {

    $("postCharCount").textContent =
        $("postContent").value.length;

});


// ===========================
// 게시글 등록
// ===========================

$("postForm").addEventListener("submit", async event => {
 event.preventDefault(); if(!ready()) return;
 const content=$('postContent').value.trim();
 if(!content || content.length>500) return toast('1~500자로 입력해 주세요.');
 await busy(event.target, async()=>{
  await addDoc(collection(db,'posts'),{ownerId:uid,content,createdAt:serverTimestamp()});
  event.target.reset(); $('postCharCount').textContent='0'; toast('새로운 이야기가 등록되었습니다.');
 });
});


// ===========================
// 댓글 화면
// ===========================

function renderComments(post) {

    const comments = [...(post.comments || [])].sort(
        (a, b) =>
            (a.date - b.date) ||
            a.id.localeCompare(b.id)
    );

    if (comments.length === 0) {

        return `
            <div class="talk-no-comments">
                첫 번째 댓글을 남겨보세요!
            </div>
        `;

    }

    // 게시글별 익명 번호 부여
    const anonymousNumbers = new Map();

    let nextNumber = 1;

    comments.forEach(comment => {

        const owner = comment.ownerId || comment.id;

        // 게시글 작성자는 번호 부여 제외
        if (
            comment.ownerId &&
            comment.ownerId === post.ownerId
        ) return;

        // 처음 댓글을 작성한 순서대로 번호 부여
        if (!anonymousNumbers.has(owner)) {

            anonymousNumbers.set(owner, nextNumber);

            nextNumber++;

        }

    });

    return comments.map(comment => {

        const isAuthor = Boolean(
            comment.ownerId &&
            comment.ownerId === post.ownerId
        );

        const owner = comment.ownerId || comment.id;

        const nickname = isAuthor
            ? "작성자 오렌지"
            : `익명 오렌지 ${anonymousNumbers.get(owner)}`;

        return `

            <div class="talk-comment">

                <div class="talk-profile">

                    ${orangeAvatar()}

                    <span class="talk-author ${isAuthor ? "is-author" : ""}">
                        ${nickname}
                    </span>

                    <span class="talk-time"
                        data-time="${new Date(comment.date).getTime()}">

                        ${relativeTime(comment.date)}

                    </span>

                    <button type="button"
                        class="talk-action talk-delete"
                        data-action="delete-comment"
                        ${comment.ownerId === uid ? "" : "hidden"}
                        data-comment-id="${escapeHTML(comment.id)}">

                        ${trashIcon()}

                        삭제

                    </button>

                </div>

                <p class="talk-content">${escapeHTML(comment.content)}</p>

            </div>

        `;

    }).join("");

}



// ===========================
// 게시글 목록 표시
// ===========================

function renderPosts() {

    $("postCount").textContent =
        `전체 ${posts.length}개`;

    if (posts.length === 0) {

        $("postList").innerHTML = `

            <div class="talk-empty">

                ${orangeAvatar()}

                <strong>아직 등록된 이야기가 없어요.</strong>

                <p>첫 번째 오렌지 이야기를 남겨보세요!</p>

            </div>

        `;

        return;

    }

    $("postList").innerHTML = posts.map(post => `

        <article class="talk-post"
            data-id="${escapeHTML(post.id)}">

            <!-- 작성자 -->

            <div class="talk-profile">

                ${orangeAvatar()}

                <span class="talk-author">
                    익명 오렌지
                </span>

                <span class="talk-time"
                    data-time="${new Date(post.date).getTime()}">

                    ${relativeTime(post.date)}

                </span>

            </div>


            <!-- 게시글 내용 -->

            <p class="talk-content">${escapeHTML(post.content)}</p>


            <!-- 좋아요 / 댓글 / 삭제 -->

            <div class="talk-actions">

                <button type="button"
                    class="talk-action ${post.liked ? "liked" : ""}"
                    data-action="like"
                    aria-label="좋아요"
                    aria-pressed="${Boolean(post.liked)}">

                    ${heartIcon()}

                    <span>${post.likes || 0}</span>

                </button>


                <button type="button"
                    class="talk-action"
                    data-action="comments"
                    aria-label="댓글"
                    aria-expanded="${openedComments.has(post.id)}">

                    ${commentIcon()}

                    <span>${(post.comments || []).length}</span>

                </button>


                <button type="button"
                    class="talk-action talk-delete"
                    data-action="delete" ${post.ownerId === uid ? "" : "hidden"}>

                    ${trashIcon()}

                    삭제

                </button>

            </div>


            <!-- 댓글 영역 -->

            <div class="talk-comments"
                ${openedComments.has(post.id) ? "" : "hidden"}>

                ${renderComments(post)}


                <!-- 댓글 작성 -->

                <form class="comment-form">

                    <textarea name="content"
                        maxlength="300"
                        placeholder="댓글을 남겨보세요."
                        required></textarea>

                    <div class="talk-reply-bottom">

                        <span class="helper">작성한 브라우저에서 삭제할 수 있어요.</span>

                        <button type="submit"
                            class="talk-submit">

                            등록

                        </button>

                    </div>

                </form>

            </div>

        </article>

    `).join("");

}


// ===========================
// 게시판 버튼 기능
// ===========================

$("postList").addEventListener("click", async event => {

    const button = event.target.closest("[data-action]");

    const article = event.target.closest(".talk-post");

    if (!button || !article) return;

    const post = posts.find(
        item => item.id === article.dataset.id
    );

    if (!post) return;

    const action = button.dataset.action;


    // 좋아요

    if (action === "like") {
      if (!ready() || pendingLikes.has(post.id)) return;
      pendingLikes.add(post.id);
      try {
        const ref=doc(db,'posts',post.id,'likes',uid);
        await runTransaction(db,async tx=>{
          const old=await tx.get(ref);
          if(old.exists()) tx.delete(ref); else tx.set(ref,{createdAt:serverTimestamp()});
        });
      } catch(e){report(e);} finally {pendingLikes.delete(post.id);}
      return;
    }


    // 댓글 열기 및 닫기

    if (action === "comments") {

        if (openedComments.has(post.id)) {

            openedComments.delete(post.id);

        } else {

            openedComments.add(post.id);

        }

        const isOpen = openedComments.has(post.id);

        article.querySelector(".talk-comments").hidden =
            !isOpen;

        button.setAttribute(
            "aria-expanded",
            String(isOpen)
        );

        return;

    }


    // 게시글 삭제
    // 기존 하단 팝업 사용

    if (action === "delete") {

        openDeleteSheet(
            "post",
            post.id
        );

        return;

    }


    // 댓글 삭제
    // 기존 하단 팝업 사용

    if (action === "delete-comment") {

        openDeleteSheet(
            "comment",
            post.id,
            button.dataset.commentId
        );

    }

});


// ===========================
// 댓글 등록
// ===========================

$("postList").addEventListener("submit", async event => {
 if(!event.target.matches('.comment-form')) return;
 event.preventDefault(); if(!ready()) return;
 const form=event.target, id=form.closest('.talk-post').dataset.id;
 const content=form.elements.content.value.trim();
 if(!content || content.length>300) return toast('댓글은 1~300자로 입력해 주세요.');
 await busy(form,async()=>{
  await addDoc(collection(db,'posts',id,'comments'),{ownerId:uid,content,createdAt:serverTimestamp()});
  form.reset(); const current=[...document.querySelectorAll('.talk-post')].find(x=>x.dataset.id===id); if(current && current.querySelector('textarea').value===content) current.querySelector('textarea').value=''; toast('댓글이 등록되었습니다.');
 });
});

// ===========================
// 사이트 최초 실행
// ===========================

renderRegisterTags(); renderFilters(); renderPosts();
$('memberCount').textContent='서버 연결 중…'; $('postCount').textContent='서버 연결 중…';
function refreshBoard(){
 const drafts=new Map([...document.querySelectorAll('.talk-post')].map(el=>[el.dataset.id,el.querySelector('textarea')?.value || '']));
 const focused=document.activeElement; const focusId=focused?.matches('.comment-form textarea') ? focused.closest('.talk-post').dataset.id : null;
 const pos=focusId ? [focused.selectionStart,focused.selectionEnd] : null;
 renderPosts();
 for(const el of document.querySelectorAll('.talk-post')) { const t=el.querySelector('textarea'); if(t) {t.value=drafts.get(el.dataset.id)||''; if(el.dataset.id===focusId){t.focus({preventScroll:true});t.setSelectionRange(...pos);}} }
}
function listenError(e){report(e); $('connectionStatus').textContent='서버 연결 오류 · 새로고침 후 다시 시도해 주세요.';}
function status(){if(membersReady&&postsReady) $('connectionStatus').textContent='실시간 연결됨';}
function millis(t){return t?.toMillis?.() ?? Date.now();}
async function connect(){
 try {
  await auth.authStateReady(); uid=(auth.currentUser || (await signInAnonymously(auth)).user).uid;
  onSnapshot(collection(db,'members'), snap=>{
   members=snap.docs.map(d=>({...d.data(),username:d.id})).filter(m=>validUsername(m.username)).map(m=>({...m,tags:Array.isArray(m.tags)?m.tags.filter(t=>typeof t==='string'):[],bio:typeof m.bio==='string'?m.bio:''}));
   membersReady=true; renderFilters(); if(currentMember&&!members.some(m=>m.username===currentMember.username)) resetDraw(); status();
  },listenError);
  onSnapshot(collection(db,'posts'),snap=>{
   const previous=new Map(posts.map(p=>[p.id,p]));
   posts=snap.docs.map(d=>{const data=d.data(), old=previous.get(d.id);return {...data,id:d.id,date:millis(data.createdAt),comments:old?.comments||[],likes:old?.likes||0,liked:old?.liked||false};}).sort((a,b)=>b.date-a.date);
   const ids=new Set(posts.map(p=>p.id));
   for(const [id,stops] of subscriptions) if(!ids.has(id)){stops.forEach(stop=>stop());subscriptions.delete(id);openedComments.delete(id);}
   for(const p of posts) if(!subscriptions.has(p.id)){
    const id=p.id;
    const stopComments=onSnapshot(collection(db,'posts',id,'comments'),ss=>{const row=posts.find(p=>p.id===id);if(!row)return;row.comments=ss.docs.map(d=>({...d.data(),id:d.id,date:millis(d.data().createdAt)})).sort((a,b)=>a.date-b.date);refreshBoard();},listenError);
    const stopLikes=onSnapshot(collection(db,'posts',id,'likes'),ss=>{const row=posts.find(p=>p.id===id);if(!row)return;row.likes=ss.size;row.liked=ss.docs.some(d=>d.id===uid);refreshBoard();},listenError);
    subscriptions.set(id,[stopComments,stopLikes]);
   }
   postsReady=true; refreshBoard();status();
  },listenError);
 }catch(e){listenError(e);}
}
connect();



// ===========================
// 내 트친소 수정하기
// ===========================

const editRegisterForm = $("registerForm");

const editSubmitButton = editRegisterForm.querySelector(
    'button[type="submit"]'
);

let editingMember = null;


// 기존 트친소 불러오기

function loadMemberForEdit(member) {

    editingMember = member.username;

    showPage("register");

    $("username").value = member.username;
    $("username").readOnly = true;

    $("bio").value = member.bio || "";

    selectedTags = [...(member.tags || [])];

    renderRegisterTags();

    $("bioCount").textContent =
        `${$("bio").value.length} / 120`;

    editSubmitButton.textContent = "수정 완료";

    $("bio").focus({
        preventScroll: true
    });

    toast("기존 트친소를 불러왔어요.");

}


// 수정하기 버튼 클릭

document.addEventListener("click", event => {

    if (!event.target.closest("#editMember")) return;

    event.preventDefault();

    if (!uid || !membersReady) {

        toast("서버 연결을 확인해 주세요.");

        return;

    }

    const myMembers = members.filter(
        member => member.ownerId === uid
    );

    if (myMembers.length === 0) {

        toast("이 브라우저에서 등록한 트친소가 없어요.");

        return;

    }

    // 등록한 트친소가 한 개라면 바로 불러오기

    if (myMembers.length === 1) {

        loadMemberForEdit(myMembers[0]);

        return;

    }

    // 여러 개라면 선택 팝업 표시

    if ($("editOverlay")) return;

    const overlay = document.createElement("div");

    overlay.id = "editOverlay";
    overlay.className = "sheet-overlay";

    overlay.innerHTML = `
        <div class="bottom-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="editSheetTitle">

            <div class="sheet-handle"></div>

            <div class="sheet-header">

                <h2 id="editSheetTitle">
                    내 트친소 수정하기
                </h2>

                <button type="button"
                    class="sheet-close"
                    aria-label="닫기">×</button>

            </div>

            <p class="sheet-description">
                수정할 트친소를 선택해 주세요.
            </p>

            <div class="edit-member-list"></div>

        </div>
    `;


    // 팝업 닫기

    function closeEditOverlay() {

        overlay.remove();

        document.body.classList.remove("sheet-open");

        document.removeEventListener(
            "keydown",
            editEscape
        );

    }

    function editEscape(event) {

        if (event.key === "Escape") {

            closeEditOverlay();

        }

    }

    overlay.querySelector(".sheet-close")
        .addEventListener("click", closeEditOverlay);

    overlay.addEventListener("click", event => {

        if (event.target === overlay) {

            closeEditOverlay();

        }

    });


    // 내 트친소 목록 표시

    myMembers.forEach(member => {

        const button = document.createElement("button");

        button.type = "button";

        button.className = "secondary-btn";

        button.style.cssText = `
            display: block;
            width: 100%;
            margin-bottom: 10px;
            padding: 14px;
        `;

        button.textContent = "@" + member.username;

        button.addEventListener("click", () => {

            closeEditOverlay();

            loadMemberForEdit(member);

        });

        overlay.querySelector(".edit-member-list")
            .appendChild(button);

    });

    document.body.appendChild(overlay);

    document.body.classList.add("sheet-open");

    document.addEventListener("keydown", editEscape);

    void overlay.offsetWidth;

    overlay.classList.add("show");

});


// 수정 완료 후 입력창 초기화

editRegisterForm.addEventListener("reset", () => {

    editingMember = null;

    $("username").readOnly = false;

    editSubmitButton.textContent = "등록하기";

});


// 수정 도중 다른 메뉴로 이동하면 초기화

document.addEventListener("click", event => {

    const nav = event.target.closest("[data-page]");

    if (
        nav &&
        nav.dataset.page !== "register" &&
        editingMember !== null
    ) {

        editRegisterForm.reset();

        selectedTags = [];

        renderRegisterTags();

        $("bioCount").textContent = "0 / 120";

    }

});

// ===========================
// ORANGE 공지 팝업
// ===========================

(() => {

    // 수지님의 푸슝 주소 입력
    const PUSHONG_URL =
    "https://yuhwanjoong.github.io/oragne/contact.html";

    // 새로운 공지 작성 시 버전 변경
    const NOTICE_KEY = "orange_notice_v2";

    const overlay = document.getElementById("noticeOverlay");
    const closeButton = document.getElementById("noticeClose");
    const dismissButton = document.getElementById("noticeDismiss");
    const hideToday = document.getElementById("noticeHideToday");
    const reopenButton = document.getElementById("noticeReopen");

    let previousNoticeFocus = null;

    if (!overlay) return;


    // 한국 날짜 가져오기

    function getToday() {

        return new Intl.DateTimeFormat("en-CA", {

            timeZone: "Asia/Seoul",

            year: "numeric",
            month: "2-digit",
            day: "2-digit"

        }).format(new Date());

    }


    // 푸슝 링크 연결

    document.querySelectorAll("[data-pushong-link]")
        .forEach(link => {

            if (
                PUSHONG_URL.startsWith("https://")
            ) {

                link.href = PUSHONG_URL;

            } else {

                link.setAttribute("aria-disabled", "true");

                link.addEventListener("click", event => {

                    event.preventDefault();

                    alert("문의 창구 준비 중입니다.");

                });

            }

        });


    // 팝업 열기

    function openNotice() {

        previousNoticeFocus = document.activeElement;

        hideToday.checked = false;

        overlay.hidden = false;

        document.body.classList.add("notice-open");

        closeButton.focus();

    }


    // 팝업 닫기

    function closeNotice() {

        if (hideToday.checked) {

            try {

                localStorage.setItem(
                    NOTICE_KEY,
                    getToday()
                );

            } catch (error) {

                console.warn("공지 설정 저장 불가", error);

            }

        }

        overlay.hidden = true;

        document.body.classList.remove("notice-open");

        if (previousNoticeFocus?.isConnected) {

            previousNoticeFocus.focus();

        }

    }


    // X 버튼

    closeButton.addEventListener(
        "click",
        closeNotice
    );


    // 하단 닫기 버튼

    dismissButton.addEventListener(
        "click",
        closeNotice
    );


    // 공지사항 다시 열기

    reopenButton?.addEventListener(
        "click",
        openNotice
    );


    // 팝업 바깥 영역 클릭

    overlay.addEventListener("click", event => {

        if (event.target === overlay) {

            closeNotice();

        }

    });


    // 키보드 조작

    document.addEventListener("keydown", event => {

        if (overlay.hidden) return;

        if (event.key === "Escape") {

            closeNotice();

        }

        if (event.key === "Tab") {

            const elements = [
                ...overlay.querySelectorAll(
                    "button, input, a[href]"
                )
            ].filter(element => !element.disabled);

            const first = elements[0];
            const last = elements[elements.length - 1];

            if (
                event.shiftKey &&
                document.activeElement === first
            ) {

                event.preventDefault();
                last.focus();

            } else if (
                !event.shiftKey &&
                document.activeElement === last
            ) {

                event.preventDefault();
                first.focus();

            }

        }

    });


    // 최초 접속 시 팝업 표시

    let savedDate = null;

    try {

        savedDate = localStorage.getItem(NOTICE_KEY);

    } catch (error) {

        console.warn("공지 설정 확인 불가", error);

    }

    if (savedDate !== getToday()) {

        openNotice();

    }

})();

// ===========================
// ORANGE 관리자 문의함
// ===========================

import {
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

(() => {

    let inquiryData = [];
    let inquiryStop = null;
    let inquiryOpen = false;

    const section = $("adminSection");

    const wrapper = document.createElement("div");

    wrapper.className = "admin-inquiry-wrapper";

    wrapper.innerHTML = `
        <button type="button"
            id="adminInquiryToggle"
            class="admin-inquiry-toggle">

            <span>비공개 문의함</span>
            <span id="pendingInquiryCount">0건</span>

        </button>

        <section class="panel"
            id="adminInquiryPanel" hidden>

            <h2>비공개 문의함</h2>

            <p class="description">
                이용자가 남긴 비공개 문의입니다.
            </p>

            <div class="inquiry-filter">

                <select id="adminInquiryFilter">
                    <option value="all">전체 문의</option>
                    <option value="pending">답변 대기</option>
                    <option value="answered">답변 완료</option>
                    <option value="done">처리 완료</option>
                </select>

            </div>

            <input type="search"
                id="adminInquirySearch"
                placeholder="X 아이디 또는 문의 내용 검색">

            <div id="adminInquiryList"></div>

        </section>
    `;

    section.prepend(wrapper);


    function renderInquiries() {

        if (!isAdmin()) return;

        const pendingCount = inquiryData.filter(
            item => item.status === "pending"
        ).length;

        $("pendingInquiryCount").textContent =
            `미처리 ${pendingCount}건`;

        const filter = $("adminInquiryFilter").value;

        const search = $("adminInquirySearch")
            .value.trim().toLowerCase();

        const filtered = inquiryData.filter(item => {

            const statusMatch =
                filter === "all" ||
                item.status === filter;

            const searchMatch =
                `${item.username || ""} ${item.content || ""}`
                    .toLowerCase()
                    .includes(search);

            return statusMatch && searchMatch;

        });

        const labels = {
            pending: "답변 대기",
            answered: "답변 완료",
            done: "처리 완료"
        };

        $("adminInquiryList").innerHTML =
            filtered.map(item => `

                <article class="data-item">

                    <div class="inquiry-card-header">

                        <strong>
                            ${escapeHTML(item.type)}
                        </strong>

                        <span class="inquiry-status ${escapeHTML(item.status)}">
                            ${labels[item.status] || "답변 대기"}
                        </span>

                    </div>

                    <p class="item-meta">
                        ${item.username
                            ? "@" + escapeHTML(item.username)
                            : "X 아이디 미입력"}
                    </p>

                    <p class="item-content">${escapeHTML(item.content)}</p>

                    <p class="item-meta">
                        접수일:
                        ${escapeHTML(formatDate(item.createdAt))}
                    </p>

                    ${item.answer ? `
                        <div class="admin-answer-box">
                            <strong>관리자 답변</strong>
                            <p>${escapeHTML(item.answer)}</p>
                        </div>
                    ` : ""}

                    <div class="item-actions inquiry-actions">

                        <button type="button"
                            class="secondary"
                            data-inquiry-action="reply"
                            data-id="${escapeHTML(item.id)}">

                            ${item.answer ? "답변 수정" : "답변하기"}

                        </button>

                        <button type="button"
                            class="primary"
                            data-inquiry-action="done"
                            data-id="${escapeHTML(item.id)}"
                            ${item.status === "done" ? "disabled" : ""}>

                            처리 완료

                        </button>

                        <button type="button"
                            class="danger"
                            data-inquiry-action="delete"
                            data-id="${escapeHTML(item.id)}">

                            삭제

                        </button>

                    </div>

                </article>

            `).join("") ||

            '<p class="empty">해당하는 문의가 없습니다.</p>';

    }


    $("adminInquiryToggle").addEventListener(
        "click", () => {

            inquiryOpen = !inquiryOpen;

            $("adminInquiryPanel").hidden =
                !inquiryOpen;

        }
    );


    $("adminInquiryFilter").addEventListener(
        "change", renderInquiries
    );


    $("adminInquirySearch").addEventListener(
        "input", renderInquiries
    );


    onAuthStateChanged(auth, user => {

        if (inquiryStop) {

            inquiryStop();
            inquiryStop = null;

        }

        inquiryData = [];
        inquiryOpen = false;

        $("adminInquiryPanel").hidden = true;

        $("adminInquiryList").replaceChildren();

        $("pendingInquiryCount").textContent = "0건";

        if (!user || user.uid !== ADMIN_UID) return;

        inquiryStop = onSnapshot(

            collection(db, "inquiries"),

            snapshot => {

                if (!isAdmin()) return;

                inquiryData = snapshot.docs.map(
                    item => ({
                        ...item.data(),
                        id: item.id
                    })
                );

                inquiryData.sort(
                    (a, b) =>
                        (b.createdAt?.toMillis() || 0)
                        -
                        (a.createdAt?.toMillis() || 0)
                );

                renderInquiries();

            },

            error => {

                console.error(error);

                $("adminInquiryList").textContent =
                    "문의함 연결 실패: " + error.code;

                $("pendingInquiryCount").textContent =
                    "연결 실패";

            }

        );

    });


    $("adminInquiryList").addEventListener(
        "click", async event => {

            const button = event.target.closest(
                "[data-inquiry-action]"
            );

            if (!button || !isAdmin()) return;

            const item = inquiryData.find(
                inquiry => inquiry.id === button.dataset.id
            );

            if (!item) return;

            const ref = doc(
                db, "inquiries", item.id
            );

            button.disabled = true;

            try {

                const action =
                    button.dataset.inquiryAction;

                // 문의 답변
                if (action === "reply") {

                    const answer = prompt(
                        "문의에 대한 답변을 입력해 주세요.",
                        item.answer || ""
                    );

                    if (answer === null) return;

                    const content = answer.trim();

                    if (
                        !content ||
                        content.length > 2000
                    ) {

                        alert("답변은 1~2000자로 입력해 주세요.");

                        return;

                    }

                    await updateDoc(ref, {

                        answer: content,

                        status: item.status === "done"
                            ? "done"
                            : "answered",

                        updatedAt: serverTimestamp()

                    });

                    alert("답변이 등록되었습니다.");

                }


                // 처리 완료
                if (action === "done") {

                    if (!confirm(
                        "해당 문의를 처리 완료하시겠습니까?"
                    )) return;

                    await updateDoc(ref, {

                        status: "done",

                        updatedAt: serverTimestamp()

                    });

                    alert("처리 완료되었습니다.");

                }


                // 문의 삭제
                if (action === "delete") {

                    if (!confirm(
                        "문의를 삭제하시겠습니까?\n이용자의 문의 내역에서도 삭제됩니다."
                    )) return;

                    await deleteDoc(ref);

                    alert("문의가 삭제되었습니다.");

                }

            } catch (error) {

                console.error(error);

                alert(
                    "처리 실패: " +
                    (error.code || error.message)
                );

            } finally {

                if (button.isConnected) {

                    button.disabled =
                        button.dataset.inquiryAction === "done"
                        && item.status === "done";

                }

            }

        }
    );

})();
