package scene

func readProjectConfig(projectType ProjectType) projectConfig {
	config := projectConfig{
		DefaultCamera: cameraConfig{
			Position: [3]float64{2.4, 1.6, 3.2},
			Target:   [3]float64{0, 0.9, 0},
			FOV:      35,
		},
	}
	config.Limits.MaxNodes = intPointer(DefaultMaxNodes)
	config.Limits.MaxTriangles = intPointer(DefaultMaxTriangles)
	config.Limits.MaxShadowLights = intPointer(DefaultMaxShadowLights)
	config.Limits.MaxBytes = intPointer(DefaultMaxBytes)

	raw, ok := decodeObject(projectType.Config)
	if !ok {
		return config
	}
	if camera, ok := object(raw["defaultCamera"]); ok {
		readVec3(camera["position"], &config.DefaultCamera.Position)
		readVec3(camera["target"], &config.DefaultCamera.Target)
		if fov, ok := number(camera["fov"]); ok {
			config.DefaultCamera.FOV = fov
		}
	}
	if limits, exists := raw["sceneLimits"]; exists {
		config.Limits.MaxNodes, config.Limits.MaxTriangles, config.Limits.MaxShadowLights = nil, nil, nil
		if values, ok := object(limits); ok {
			config.Limits.MaxNodes = readLimit(values, "maxNodes")
			config.Limits.MaxTriangles = readLimit(values, "maxTriangles")
			config.Limits.MaxShadowLights = readLimit(values, "maxShadowLights")
		}
	}
	return config
}

func readLimit(values map[string]any, key string) *int {
	value, exists := values[key]
	if !exists || value == nil {
		return nil
	}
	parsed, ok := integer(value)
	if !ok {
		return nil
	}
	return intPointer(parsed)
}

func readVec3(value any, target *[3]float64) bool {
	values, ok := array(value)
	if !ok || len(values) != 3 {
		return false
	}
	var result [3]float64
	for index, item := range values {
		parsed, ok := number(item)
		if !ok {
			return false
		}
		result[index] = parsed
	}
	*target = result
	return true
}

func intPointer(value int) *int { return &value }

func resolveValidationLimits(config projectConfig) validationLimits {
	limits := validationLimits{maxNodes: DefaultMaxNodes, maxShadowLights: DefaultMaxShadowLights, maxBytes: DefaultMaxBytes}
	if config.Limits.MaxNodes != nil {
		limits.maxNodes = *config.Limits.MaxNodes
	}
	if config.Limits.MaxShadowLights != nil {
		limits.maxShadowLights = *config.Limits.MaxShadowLights
	}
	return limits
}
