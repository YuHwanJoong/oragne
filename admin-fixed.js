
import { initializeApp } from
    "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
    getAuth,
    setPersistence,
    inMemoryPersistence,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    getFirestore,
    collection,
    doc,
    onSnapshot,
    updateDoc,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";


// ==========================
// Firebase 설정
// ==========================

const firebaseConfig = {
    apiKey: "AIzaSyAumcY5rCTTte9KHLAq2-t_Y5DA9xsjIn0",
    authDomain: "orange-match.firebaseapp.com",
    projectId: "orange-match",
    storageBucket: "orange-match.firebasestorage.app",
    messagingSenderId: "388041091157",
    appId: "1:388041091157:web:f2488461f9ddd9e1e20cdc"
};

const app = initializeApp(firebaseConfig, "orange-admin");
const auth = getAuth(app);
const db = getFirestore(app);

const ADMIN_UID = "E4ss1RsBJjYWBuZspWF6KIukrth2";

const $ = id => document.getElementById(id);

let members = [];
let posts = [];
let comments = [];

let currentTab = "members";
let listeners = [];
let commentListeners = new Map();


// ==========================
// 공통 기능
// ==========================

function isAdmin() {
    return auth.currentUser?.uid === ADMIN_UID;
}

function escapeHTML(value) {
    return String(value ?? "").replace(
        /[&<>"']/g,
        char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]
    );
}

function formatDate(value) {
    if (!value) return "";

    const date = value.toDate?.() || new Date(value);

    return date.toLocaleString("ko-KR");
}

function timestamp(value) {
    return value?.toMillis?.() || 0;
}

function status(message) {
    $("status").textContent = message;
}

function report(error) {
    console.error(error);

    status(
        error.code === "permission-denied"
            ? "관리자 권한을 확인해 주세요."
            : "오류: " + (error.code || error.message)
    );
}


// ==========================
// 관리자 로그인
// ==========================

$("loginForm").addEventListener("submit", async event => {

    event.preventDefault();

    const button = event.target.querySelector("button");

    button.disabled = true;
    button.textContent = "로그인 중...";
    $("loginError").textContent = "";

    try {

        await setPersistence(auth, inMemoryPersistence);

        const result = await signInWithEmailAndPassword(
            auth,
            $("email").value.trim(),
            $("password").value
        );

        if (result.user.uid !== ADMIN_UID) {

            await signOut(auth);

            $("loginError").textContent =
                "관리자 계정이 아닙니다.";

            return;
        }

        $("loginForm").reset();

    } catch (error) {

        console.error("로그인 오류:", error);

        $("loginError").textContent =
            "로그인 실패: " + (error.code || error.message);

    } finally {

        button.disabled = false;
        button.textContent = "로그인";

    }

});


// ==========================
// 로그아웃
// ==========================

$("logoutBtn").addEventListener("click", async () => {

    try {

        await signOut(auth);

    } catch (error) {

        report(error);

    }

});


// ==========================
// 연결 종료
// ==========================

function stopListeners() {

    listeners.forEach(stop => stop());
    listeners = [];

    commentListeners.forEach(stop => stop());
    commentListeners.clear();

    members = [];
    posts = [];
    comments = [];

    $("dataList").replaceChildren();

    $("memberCount").textContent = "—";
    $("postCount").textContent = "—";
    $("commentCount").textContent = "—";

}


// ==========================
// 로그인 상태 확인
// ==========================

onAuthStateChanged(auth, user => {

    stopListeners();

    if (!user || user.uid !== ADMIN_UID) {

        $("loginSection").hidden = false;
        $("adminSection").hidden = true;

        return;

    }

    $("loginSection").hidden = true;
    $("adminSection").hidden = false;

    connect();

});


// ==========================
// 실시간 데이터 연결
// ==========================

function connect() {

    if (!isAdmin()) return;

    status("데이터 연결 중...");

    // 트친소 목록

    listeners.push(

        onSnapshot(
            collection(db, "members"),

            snapshot => {

                members = snapshot.docs.map(item => ({
                    ...item.data(),
                    id: item.id
                }));

                members.sort((a, b) =>
                    a.id.localeCompare(b.id)
                );

                render();
                status("");

            },

            report
        )

    );


    // 게시글 목록

    listeners.push(

        onSnapshot(
            collection(db, "posts"),

            snapshot => {

                posts = snapshot.docs.map(item => ({
                    ...item.data(),
                    id: item.id
                }));

                posts.sort((a, b) =>
                    timestamp(b.createdAt) -
                    timestamp(a.createdAt)
                );

                const postIds = new Set(
                    posts.map(post => post.id)
                );

                // 삭제된 게시글 연결 해제

                commentListeners.forEach((stop, id) => {

                    if (!postIds.has(id)) {

                        stop();
                        commentListeners.delete(id);

                        comments = comments.filter(
                            item => item.postId !== id
                        );

                    }

                });


                // 댓글 불러오기

                posts.forEach(post => {

                    if (commentListeners.has(post.id)) {
                        return;
                    }

                    const stop = onSnapshot(

                        collection(
                            db,
                            "posts",
                            post.id,
                            "comments"
                        ),

                        snapshot => {

                            comments = comments.filter(
                                item => item.postId !== post.id
                            );

                            const newComments =
                                snapshot.docs.map(item => ({
                                    ...item.data(),
                                    id: item.id,
                                    postId: post.id
                                }));

                            comments.push(...newComments);

                            comments.sort((a, b) =>
                                timestamp(b.createdAt) -
                                timestamp(a.createdAt)
                            );

                            render();

                        },

                        report

                    );

                    commentListeners.set(post.id, stop);

                });

                render();

            },

            report
        )

    );

}


// ==========================
// 탭 전환
// ==========================

document.querySelectorAll(".tab").forEach(button => {

    button.addEventListener("click", () => {

        currentTab = button.dataset.tab;

        document.querySelectorAll(".tab").forEach(tab => {

            tab.classList.toggle(
                "active",
                tab === button
            );

        });

        $("searchInput").value = "";

        $("searchInput").placeholder =
            currentTab === "members"
                ? "X 아이디 검색"
                : "내용 검색";

        render();

    });

});

$("searchInput").addEventListener("input", render);


// ==========================
// 화면 출력
// ==========================

function render() {

    if (!isAdmin()) return;

    $("memberCount").textContent = members.length;
    $("postCount").textContent = posts.length;
    $("commentCount").textContent = comments.length;

    const query = $("searchInput").value
        .trim()
        .toLowerCase();

    let data = [];
    let html = "";

    if (currentTab === "members") {

        data = members.filter(member =>
            ("@" + member.id)
                .toLowerCase()
                .includes(query)
        );

        html = data.map(renderMember).join("");

    } else if (currentTab === "posts") {

        data = posts.filter(post =>
            String(post.content || "")
                .toLowerCase()
                .includes(query)
        );

        html = data.map(renderPost).join("");

    } else {

        data = comments.filter(comment =>
            String(comment.content || "")
                .toLowerCase()
                .includes(query)
        );

        html = data.map(renderComment).join("");

    }

    $("resultCount").textContent =
        `총 ${data.length}개`;

    $("dataList").innerHTML =
        html || '<p class="empty">등록된 데이터가 없습니다.</p>';

}


// ==========================
// 트친소 카드
// ==========================

function renderMember(member) {

    const tags = Array.isArray(member.tags)
        ? member.tags
        : [];

    return `
        <article class="data-item">

            <div class="item-title">
                @${escapeHTML(member.id)}
            </div>

            <div class="tags">

                ${tags.map(tag => `
                    <span class="tag">
                        #${escapeHTML(tag)}
                    </span>
                `).join("")}

            </div>

            <p class="item-content">
                ${escapeHTML(member.bio || "자기소개 없음")}
            </p>

            <p class="item-meta">
                등록일:
                ${escapeHTML(formatDate(member.createdAt))}
            </p>

            <div class="item-actions">

                <button class="secondary"
                    data-action="edit-member"
                    data-id="${escapeHTML(member.id)}">
                    수정
                </button>

                <button class="danger"
                    data-action="delete-member"
                    data-id="${escapeHTML(member.id)}">
                    삭제
                </button>

            </div>

        </article>
    `;

}


// ==========================
// 게시글 카드
// ==========================

function renderPost(post) {

    const count = comments.filter(
        item => item.postId === post.id
    ).length;

    return `
        <article class="data-item">

            <div class="item-title">
                익명 게시글
            </div>

            <p class="item-content">
                ${escapeHTML(post.content)}
            </p>

            <p class="item-meta">
                ${escapeHTML(formatDate(post.createdAt))}
                · 댓글 ${count}개
            </p>

            <div class="item-actions">

                <button class="danger"
                    data-action="delete-post"
                    data-id="${escapeHTML(post.id)}">
                    게시글 삭제
                </button>

            </div>

        </article>
    `;

}


// ==========================
// 댓글 카드
// ==========================

function renderComment(comment) {

    const post = posts.find(
        item => item.id === comment.postId
    );

    return `
        <article class="data-item">

            <div class="item-title">
                익명 댓글
            </div>

            <p class="item-meta">
                원본 게시글:
                ${escapeHTML(
                    String(post?.content || "").slice(0, 50)
                )}
            </p>

            <p class="item-content">
                ${escapeHTML(comment.content)}
            </p>

            <p class="item-meta">
                ${escapeHTML(formatDate(comment.createdAt))}
            </p>

            <div class="item-actions">

                <button class="danger"
                    data-action="delete-comment"
                    data-id="${escapeHTML(comment.id)}"
                    data-post-id="${escapeHTML(comment.postId)}">
                    댓글 삭제
                </button>

            </div>

        </article>
    `;

}


// ==========================
// 수정 및 삭제 기능
// ==========================

$("dataList").addEventListener("click", async event => {

    const button = event.target.closest("[data-action]");

    if (!button || !isAdmin()) return;

    const action = button.dataset.action;
    const id = button.dataset.id;
    const postId = button.dataset.postId;

    button.disabled = true;

    try {

        // 트친소 수정

        if (action === "edit-member") {

            const member = members.find(
                item => item.id === id
            );

            if (!member) return;

            const bio = prompt(
                `@${id} 자기소개 수정 (최대 120자)`,
                member.bio || ""
            );

            if (bio === null) return;

            if (bio.trim().length > 120) {

                alert("자기소개는 최대 120자입니다.");

                return;

            }

            const tagInput = prompt(
                "해시태그를 쉼표로 구분해 입력해 주세요. (최대 3개)",
                (member.tags || []).join(", ")
            );

            if (tagInput === null) return;

            const tags = [...new Set(
                tagInput.split(",")
                    .map(tag =>
                        tag.trim().replace(/^#/, "")
                    )
                    .filter(Boolean)
            )];

            if (tags.length > 3) {

                alert("해시태그는 최대 3개까지 가능합니다.");

                return;

            }

            await updateDoc(
                doc(db, "members", id),
                {
                    bio: bio.trim(),
                    tags
                }
            );

            alert("트친소가 수정되었습니다.");

        }


        // 트친소 삭제

        if (action === "delete-member") {

            if (!confirm(
                `@${id} 트친소를 삭제하시겠습니까?\n삭제 후 복구할 수 없습니다.`
            )) return;

            await deleteDoc(
                doc(db, "members", id)
            );

            alert("트친소가 삭제되었습니다.");

        }


        // 게시글 삭제

        if (action === "delete-post") {

            if (!confirm(
                "해당 게시글을 삭제하시겠습니까?\n삭제 후 복구할 수 없습니다."
            )) return;

            await deleteDoc(
                doc(db, "posts", id)
            );

            alert("게시글이 삭제되었습니다.");

        }


        // 댓글 삭제

        if (action === "delete-comment") {

            if (!confirm(
                "해당 댓글을 삭제하시겠습니까?"
            )) return;

            await deleteDoc(
                doc(
                    db,
                    "posts",
                    postId,
                    "comments",
                    id
                )
            );

            alert("댓글이 삭제되었습니다.");

        }

    } catch (error) {

        report(error);

        alert(
            "처리 실패: " + (error.code || error.message)
        );

    } finally {

        button.disabled = false;

    }

});

console.log("ORANGE ADMIN 연결 코드 로드 완료");
