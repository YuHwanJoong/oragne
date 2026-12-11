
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

// 데이터 불러오기
function loadData(key, fallback) {
    try {
        const value = localStorage.getItem(key);
        const data = value ? JSON.parse(value) : fallback;

        return Array.isArray(data) ? data : fallback;
    } catch {
        return fallback;
    }
}

// 기존 가상 테스트 계정 제거
let members = loadData("orange_members", []).filter(
    member => !member.demo
);

let posts = loadData("orange_posts", []);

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

// 트친소 데이터 저장
function saveMembers() {
    localStorage.setItem(
        "orange_members",
        JSON.stringify(members)
    );
}

// 게시판 데이터 저장
function savePosts() {
    localStorage.setItem(
        "orange_posts",
        JSON.stringify(posts)
    );
}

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
        renderBoardFilters();
        renderPosts();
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

function renderFilters() {

    const tags = [
        ...new Set([
            "전체",
            ...PRESET_TAGS,
            ...members.flatMap(member => member.tags || [])
        ])
    ];

    if (!tags.includes(activeFilter)) {
        activeFilter = "전체";
    }

    $("filters").innerHTML = "";

    tags.forEach(tag => {

        const button = document.createElement("button");

        button.type = "button";
        button.textContent = tag;

        button.className =
            "tag" + (activeFilter === tag ? " active" : "");

        button.addEventListener("click", () => {

            if (isDrawing) return;

            activeFilter = tag;

            resetDraw();
            renderFilters();

        });

        $("filters").appendChild(button);

    });

    const count = activeFilter === "전체"
        ? members.length
        : members.filter(member =>
            member.tags.includes(activeFilter)
        ).length;

    $("memberCount").textContent =
        `등록된 트친 ${count}명`;

}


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

        <p>
            ${escapeHTML(member.bio || "함께 응원해요!")}
        </p>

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

    if (isDrawing) return;

    let pool = activeFilter === "전체"
        ? [...members]
        : members.filter(member =>
            member.tags.includes(activeFilter)
        );

    if (pool.length === 0) {

        toast("아직 등록된 트친이 없어요.");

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

// X에 결과 공유
$("shareBtn").addEventListener("click", () => {

    if (!currentMember) return;

    const text =
        `ORANGE에서 오늘의 트친을 뽑았어요!\n` +
        `@${currentMember.username}\n\n` +
        `#ORANGE #HLE #트친소`;

    const url =
        "https://twitter.com/intent/tweet?text=" +
        encodeURIComponent(text);

    window.open(
        url,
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

$("registerForm").addEventListener("submit", event => {

    event.preventDefault();

    const username = $("username").value
        .trim()
        .replace(/^@/, "")
        .toLowerCase();

    const bio = $("bio").value.trim();
    const password = $("password").value;

    if (!validUsername(username)) {

        toast("X 아이디를 정확하게 입력해 주세요.");

        return;

    }

    if (!validPassword(password)) {

        toast("비밀번호는 숫자 4자리로 입력해 주세요.");

        return;

    }

    const existing = members.findIndex(
        member => member.username === username
    );

    if (existing !== -1) {

        if (members[existing].password !== password) {

            toast("이미 등록된 아이디입니다. 비밀번호를 확인해 주세요.");

            return;

        }

    }

    const data = {
        username,
        tags: [...selectedTags],
        bio,
        password
    };

    if (existing !== -1) {

        members[existing] = data;

    } else {

        members.push(data);

    }

    saveMembers();

    event.target.reset();

    selectedTags = [];

    renderRegisterTags();

    $("bioCount").textContent = "0 / 120";

    activeFilter = "전체";

    resetDraw();

    toast(
        existing !== -1
            ? "트친소가 수정되었습니다!"
            : "트친소가 등록되었습니다!"
    );

    showPage("draw");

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
    $("deleteUsername").required = isMember;

    if (type === "member") {

        $("deleteTitle").textContent =
            "내 트친소 삭제하기";

        $("deleteDescription").textContent =
            "등록하신 아이디와 비밀번호를 입력해 주세요.";

        $("deleteNotice").textContent =
            "삭제된 트친소는 복구할 수 없어요.";

    } else if (type === "post") {

        $("deleteTitle").textContent =
            "게시글 삭제하기";

        $("deleteDescription").textContent =
            "게시글을 작성할 때 입력한 비밀번호를 입력해 주세요.";

        $("deleteNotice").textContent =
            "삭제된 게시글은 복구할 수 없어요.";

    } else {

        $("deleteTitle").textContent =
            "댓글 삭제하기";

        $("deleteDescription").textContent =
            "댓글을 작성할 때 입력한 비밀번호를 입력해 주세요.";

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

$("deleteForm").addEventListener("submit", event => {

    event.preventDefault();

    if (!deleteContext) return;

    const password = $("deletePassword").value;
    const error = $("deleteError");

    error.textContent = "";

    if (!validPassword(password)) {

        error.textContent =
            "비밀번호는 숫자 4자리로 입력해 주세요.";

        return;

    }

    // 트친소 삭제
    if (deleteContext.type === "member") {

        const username = $("deleteUsername").value
            .trim()
            .replace(/^@/, "")
            .toLowerCase();

        if (!validUsername(username)) {

            error.textContent =
                "X 아이디를 정확하게 입력해 주세요.";

            return;

        }

        const member = members.find(
            item => item.username === username
        );

        if (!member) {

            error.textContent =
                "등록된 아이디를 찾을 수 없어요.";

            return;

        }

        if (password !== member.password) {

            error.textContent =
                "비밀번호가 일치하지 않아요.";

            return;

        }

        members = members.filter(
            item => item.username !== username
        );

        saveMembers();

        resetDraw();
        renderFilters();

        closeDeleteSheet();

        toast("트친소가 삭제되었습니다.");

        return;

    }

    const post = posts.find(
        item => item.id === deleteContext.postId
    );

    if (!post) {

        error.textContent =
            "게시글을 찾을 수 없어요.";

        return;

    }

    // 게시글 삭제
    if (deleteContext.type === "post") {

        if (password !== post.password) {

            error.textContent =
                "비밀번호가 일치하지 않아요.";

            return;

        }

        posts = posts.filter(
            item => item.id !== post.id
        );

        openedComments.delete(post.id);

        savePosts();
        renderPosts();

        closeDeleteSheet();

        toast("게시글이 삭제되었습니다.");

        return;

    }

    // 댓글 삭제
    if (deleteContext.type === "comment") {

        const comment = post.comments.find(
            item => item.id === deleteContext.commentId
        );

        if (!comment) {

            error.textContent =
                "댓글을 찾을 수 없어요.";

            return;

        }

        if (password !== comment.password) {

            error.textContent =
                "비밀번호가 일치하지 않아요.";

            return;

        }

        post.comments = post.comments.filter(
            item => item.id !== comment.id
        );

        savePosts();
        renderPosts();

        closeDeleteSheet();

        toast("댓글이 삭제되었습니다.");

    }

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

$("postForm").addEventListener("submit", event => {

    event.preventDefault();

    const content = $("postContent").value.trim();

    const password = $("postPassword").value;

    if (!content) {

        toast("이야기를 입력해 주세요.");

        return;

    }

    if (content.length > 500) {

        toast("이야기는 최대 500자까지 작성할 수 있어요.");

        return;

    }

    if (!validPassword(password)) {

        toast("비밀번호는 숫자 4자리로 입력해 주세요.");

        return;

    }

    posts.unshift({

        id: makeId(),

        nickname: "익명 오렌지",

        content,

        password,

        date: Date.now(),

        likes: 0,

        liked: false,

        comments: []

    });

    savePosts();

    event.target.reset();

    $("postCharCount").textContent = "0";

    renderPosts();

    toast("새로운 이야기가 등록되었습니다.");

});


// ===========================
// 댓글 화면
// ===========================

function renderComments(post) {

    const comments = post.comments || [];

    if (comments.length === 0) {

        return `
            <div class="talk-no-comments">
                첫 번째 댓글을 남겨보세요!
            </div>
        `;

    }

    return comments.map(comment => `

        <div class="talk-comment">

            <div class="talk-profile">

                ${orangeAvatar()}

                <span class="talk-author">
                    익명 오렌지
                </span>

                <span class="talk-time"
                    data-time="${new Date(comment.date).getTime()}">

                    ${relativeTime(comment.date)}

                </span>

                <button type="button"
                    class="talk-action talk-delete"
                    data-action="delete-comment"
                    data-comment-id="${escapeHTML(comment.id)}">

                    ${trashIcon()}

                    삭제

                </button>

            </div>

            <p class="talk-content">${escapeHTML(comment.content)}</p>

        </div>

    `).join("");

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
                    data-action="delete">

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

                        <div class="talk-password">

                            ${lockIcon()}

                            <input name="password"
                                type="password"
                                inputmode="numeric"
                                pattern="[0-9]{4}"
                                maxlength="4"
                                placeholder="삭제 비밀번호 4자리"
                                autocomplete="off"
                                required>

                        </div>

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

$("postList").addEventListener("click", event => {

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

        post.liked = !post.liked;

        post.likes = Math.max(
            0,
            (Number(post.likes) || 0) +
            (post.liked ? 1 : -1)
        );

        savePosts();

        button.classList.toggle(
            "liked",
            post.liked
        );

        button.setAttribute(
            "aria-pressed",
            String(post.liked)
        );

        button.querySelector("span").textContent =
            post.likes;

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

$("postList").addEventListener("submit", event => {

    if (!event.target.matches(".comment-form")) {
        return;
    }

    event.preventDefault();

    const form = event.target;

    const article = form.closest(".talk-post");

    const post = posts.find(
        item => item.id === article.dataset.id
    );

    if (!post) return;

    const data = new FormData(form);

    const content = String(
        data.get("content") || ""
    ).trim();

    const password = String(
        data.get("password") || ""
    );

    if (!content) {

        toast("댓글 내용을 입력해 주세요.");

        return;

    }

    if (content.length > 300) {

        toast("댓글은 최대 300자까지 작성할 수 있어요.");

        return;

    }

    if (!validPassword(password)) {

        toast("비밀번호는 숫자 4자리로 입력해 주세요.");

        return;

    }

    if (!Array.isArray(post.comments)) {

        post.comments = [];

    }

    post.comments.push({

        id: makeId(),

        nickname: "익명 오렌지",

        content,

        password,

        date: Date.now()

    });

    openedComments.add(post.id);

    savePosts();

    renderPosts();

    toast("댓글이 등록되었습니다.");

});


// ===========================
// 사이트 최초 실행
// ===========================

saveMembers();

renderFilters();
renderRegisterTags();
renderPosts();
