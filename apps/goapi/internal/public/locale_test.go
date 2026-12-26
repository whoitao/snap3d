package public

import "testing"

func TestResolveContentLocale(t *testing.T) {
	languages := []Language{
		{Code: "zh-CN", IsEnabled: true, IsDefault: true},
		{Code: "en-US", IsEnabled: true},
		{Code: "fr-FR", IsEnabled: false},
	}
	for _, testCase := range []struct {
		requested, header, expected string
	}{
		{requested: "en-us", expected: "en-US"},
		{requested: "en", expected: "en-US"},
		{requested: "fr-FR", expected: "zh-CN"},
		{header: "en-GB,en;q=0.8", expected: "en-US"},
		{header: "fr-FR,en-US;q=0.8", expected: "en-US"},
		{requested: "unknown", header: "unknown", expected: "zh-CN"},
	} {
		if actual := ResolveContentLocale(testCase.requested, testCase.header, languages); actual != testCase.expected {
			t.Errorf("ResolveContentLocale(%q, %q) = %q, want %q", testCase.requested, testCase.header, actual, testCase.expected)
		}
	}
	if actual := ResolveContentLocale("", "", nil); actual != "zh-CN" {
		t.Fatalf("empty languages locale = %q", actual)
	}
}
