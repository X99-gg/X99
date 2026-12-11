X99 서버 이전 파일 안내

포함 파일
- X99_index.html : 최신 index (1).html을 바탕으로 Firebase 통신을 Render REST API + Socket.IO로 교체한 파일
- server.js : 기존 서버에 사용자 코인/게임 잠금/상품 코드 API를 추가한 서버 코드
- package.json : Render Node.js 의존성/시작 명령
- migration.sql : 기존 Neon DB를 삭제하지 않고 필요한 컬럼/테이블을 추가하는 SQL

중요: 이 파일들은 배포 전 테스트용 완성 후보입니다. Render/Neon 실계정 연결 및 두 기기 실시간 게임 테스트는 이 환경에서 수행할 수 없었습니다. 먼저 백업한 뒤 테스트 서비스/테스트 방에서 검증하세요.

설치 순서
1. Neon SQL Editor에서 migration.sql 전체를 실행합니다. 기존 테이블/데이터를 삭제하지 않습니다.
2. GitHub 저장소의 server 폴더에 server.js와 package.json을 올립니다.
3. Render 서비스 Root Directory가 server인지 확인합니다. Build Command: npm install / Start Command: npm start.
4. Render 환경변수 DATABASE_URL은 기존 값을 유지합니다.
5. 개발자 모드를 쓰려면 ADMIN_UID와 ADMIN_SECRET을 Render 환경변수로 추가해야 합니다.
   - ADMIN_SECRET은 길고 임의의 비밀 문자열로 설정하고 누구에게도 공개하지 않습니다.
   - ADMIN_UID는 내 브라우저의 개발자 도구 콘솔에서 localStorage.getItem('x99_uid_v1')을 실행해 나온 값입니다.
   - ADMIN_UID를 등록하면 그 브라우저 프로필에서만 개발자 모드 권한을 갖습니다. 다른 기기/브라우저에서는 별도 설정이 필요합니다.
6. GitHub Pages의 기존 index.html을 백업한 뒤 X99_index.html의 내용을 index.html로 올립니다.
7. Render의 https://x99-avn4.onrender.com/health 에서 healthy/database connected를 확인합니다.
8. 방 생성/참가/채팅/게임 진행/코인/코드 등록을 서로 다른 브라우저 두 개에서 시험합니다.

주의사항
- 사용자 ID는 브라우저 localStorage에 저장되는 임의 ID입니다. 브라우저 데이터 삭제 또는 다른 기기 사용 시 새 사용자로 인식됩니다.
- 기존 Firebase에 저장된 코인/잠금 해제 데이터는 자동 이전되지 않습니다.
- 관리자 UID를 설정하기 전에는 개발자 모드 API가 거부됩니다.
- 무료 Render 인스턴스는 잠자기/재기동으로 첫 연결이 늦어질 수 있습니다.
- 실제 운영 전에는 서버의 요청 인증, 방 업데이트 동시성 및 모든 게임 유형을 추가 검증해야 합니다.
