export const MESSAGES = {
  storageUnavailable:
    '이 브라우저에서는 우체통 저장을 사용할 수 없어요. 편지는 파일로만 보관해 주세요.',
  storageWarning: '우체통에는 보관하지 못했어요. 파일을 꼭 보관해 주세요.',
  keepLocalOff:
    '이 기기 우체통에는 보관하지 않았어요. .fletter 파일을 꼭 보관해 주세요.',
  transientRecord:
    '이 편지는 이 세션에만 보관돼요. 새로고침하면 사라져요.',
  draftRestored: '임시 저장된 초안을 불러왔어요.',
  draftSaved: '임시 저장됨',
  draftError:
    '임시 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.',
  draftCleared: '초안을 지웠어요.',
  downloadAgain:
    '파일을 다시 내려받았어요. 브라우저의 다운로드 목록을 확인해 주세요.',
  calendarDownloaded:
    '열람일을 캘린더 파일(.ics)로 내려받았어요. 캘린더 앱에서 열어 추가할 수 있어요.',
  calendarFailed: '캘린더 파일을 만들지 못했어요. 잠시 후 다시 시도해 주세요.',
  labelSaved: '카드 별명을 저장했어요.',
  labelCleared: '카드 별명을 지웠어요.',
  sealFailed: '봉인하지 못했어요. 잠시 후 다시 시도해 주세요.',
  openFailed: '편지를 열지 못했어요. 잠시 후 다시 시도해 주세요.',
  importFailed: '편지를 가져오지 못했어요. 파일을 확인해 주세요.',
  deleteFailed: '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.',
  deleted: '이 기기의 우체통에서 삭제했어요.',
  exportedText:
    '텍스트 파일을 내보냈어요. 암호화되지 않은 파일이니 보관에 주의하세요.',
  certificateGenericNote:
    '받는 사람과 제목은 편지를 연 뒤에 인증서에 넣을 수 있어요.',
  noServer: '편지 본문과 비밀번호는 서버로 전송되지 않아요.',
  timeLockNotice:
    '약속을 지키는 타임캡슐이에요. 열람일 확인은 기기 시간 기준이라, 기기 시간을 바꾸면 미리 볼 수 있어요.',
  recoveryNotice:
    '비밀번호를 잊으면 편지를 열 수 없어요. 파일과 비밀번호를 꼭 보관해 주세요.',
  publicDeviceNotice:
    '공용 기기에서는 쓰고 나서 초안을 지워 주세요. 봉인하면 초안은 자동으로 삭제돼요.',
} as const;
