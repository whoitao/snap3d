package public

import "strings"

// ResolveContentLocale 按 query.locale → Accept-Language → 默认语言解析启用语言。
func ResolveContentLocale(requested, acceptLanguage string, languages []Language) string {
	enabled := make([]Language, 0, len(languages))
	byLower := make(map[string]string, len(languages))
	for _, language := range languages {
		if !language.IsEnabled {
			continue
		}
		enabled = append(enabled, language)
		byLower[strings.ToLower(language.Code)] = language.Code
	}

	defaultLocale := "zh-CN"
	if len(languages) > 0 {
		defaultLocale = languages[0].Code
	}
	for _, language := range languages {
		if language.IsDefault {
			defaultLocale = language.Code
			break
		}
	}

	pick := func(value string) string {
		tag := strings.TrimSpace(value)
		if tag == "" {
			return ""
		}
		for _, language := range enabled {
			if language.Code == tag {
				return tag
			}
		}
		if exact := byLower[strings.ToLower(tag)]; exact != "" {
			return exact
		}
		base := strings.ToLower(strings.SplitN(tag, "-", 2)[0])
		for _, language := range enabled {
			if strings.ToLower(strings.SplitN(language.Code, "-", 2)[0]) == base {
				return language.Code
			}
		}
		return ""
	}

	if locale := pick(requested); locale != "" {
		return locale
	}
	for _, part := range strings.Split(acceptLanguage, ",") {
		if locale := pick(strings.SplitN(part, ";", 2)[0]); locale != "" {
			return locale
		}
	}
	return defaultLocale
}
