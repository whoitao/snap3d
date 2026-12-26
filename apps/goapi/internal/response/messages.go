package response

import "strings"

const (
	LocaleZH = "zh-CN"
	LocaleEN = "en-US"
)

var errorMessages = map[int]map[string]string{
	CodeValidationFailed: {
		LocaleZH: "请求参数不合法",
		LocaleEN: "Invalid request parameters",
	},
	CodeUnauthorized: {
		LocaleZH: "请先登录",
		LocaleEN: "Please sign in first",
	},
	CodeForbidden: {
		LocaleZH: "没有权限执行该操作",
		LocaleEN: "You do not have permission to perform this action",
	},
	CodeNotFound: {
		LocaleZH: "请求的资源不存在",
		LocaleEN: "The requested resource was not found",
	},
	CodeInvalidState: {
		LocaleZH: "当前状态不允许该操作",
		LocaleEN: "The current state does not allow this action",
	},
	CodeRevisionMismatch: {
		LocaleZH: "项目已在其他位置更新，请刷新后重试",
		LocaleEN: "The project was updated elsewhere. Refresh and try again.",
	},
	CodeSceneShrinkBlocked: {
		LocaleZH: "场景规模会大幅缩小，已阻止覆盖；确认删除请显式允许后重试",
		LocaleEN: "This save would drastically shrink the scene and was blocked. Confirm the deletion and retry with explicit permission.",
	},
	CodeUpgradeRequired: {
		LocaleZH: "当前客户端不支持该场景的新能力，请刷新或升级后重试",
		LocaleEN: "This client does not support the scene capabilities. Refresh or upgrade the client and try again.",
	},
	CodeShareRevoked: {
		LocaleZH: "分享链接已失效",
		LocaleEN: "This share link is no longer available",
	},
	CodeSceneTooLarge: {
		LocaleZH: "场景超出大小或节点上限",
		LocaleEN: "The scene exceeds the size or node limit",
	},
	CodeUnsupportedFormat: {
		LocaleZH: "不支持该导出格式",
		LocaleEN: "This export format is not supported",
	},
	CodeQuotaExceeded: {
		LocaleZH: "项目数量或存储空间已用尽",
		LocaleEN: "Project or storage quota has been reached",
	},
	CodeSceneBudgetExceeded: {
		LocaleZH: "场景超出项目预算限制",
		LocaleEN: "The scene exceeds the project budget limits",
	},
	CodeRateLimited: {
		LocaleZH: "请求过于频繁，请稍后再试",
		LocaleEN: "Too many requests. Please try again later.",
	},
	CodeInternalError: {
		LocaleZH: "服务暂时不可用，请稍后重试",
		LocaleEN: "The service is temporarily unavailable",
	},
	CodeExportFailed: {
		LocaleZH: "导出失败，请重试",
		LocaleEN: "Export failed. Please try again.",
	},
}

// ResolveLocale 与 shared/messages.ts 一致：只读取首个语言标签，非法值回退中文。
func ResolveLocale(acceptLanguage string) string {
	tag := strings.ToLower(strings.TrimSpace(strings.SplitN(strings.SplitN(acceptLanguage, ",", 2)[0], ";", 2)[0]))
	switch {
	case strings.HasPrefix(tag, "zh"):
		return LocaleZH
	case strings.HasPrefix(tag, "en"):
		return LocaleEN
	default:
		return LocaleZH
	}
}

func LocalizedError(code int, acceptLanguage string) string {
	messages := errorMessages[code]
	locale := ResolveLocale(acceptLanguage)
	if message := messages[locale]; message != "" {
		return message
	}
	return messages[LocaleZH]
}
