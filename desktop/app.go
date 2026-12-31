package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

type App struct {
	ctx     context.Context
	cmd     *exec.Cmd
	mu      sync.Mutex
	ready   chan error
	port    string
	dataDir string
}

func NewApp() *App {
	return &App{
		ready: make(chan error, 1),
		port:  "8977",
	}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	go a.startSidecar()
}

func (a *App) shutdown(_ context.Context) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cmd != nil && a.cmd.Process != nil {
		_ = a.cmd.Process.Kill()
		a.cmd = nil
	}
}

func (a *App) WaitForServer() (string, error) {
	err := <-a.ready
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("http://127.0.0.1:%s", a.port), nil
}

func (a *App) resolveDataDir() (string, error) {
	if a.dataDir != "" {
		return a.dataDir, nil
	}
	var base string
	switch runtime.GOOS {
	case "darwin":
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		base = filepath.Join(home, "Library", "Application Support", "SapaWA")
	case "windows":
		localApp := os.Getenv("LOCALAPPDATA")
		if localApp == "" {
			home, err := os.UserHomeDir()
			if err != nil {
				return "", err
			}
			localApp = filepath.Join(home, "AppData", "Local")
		}
		base = filepath.Join(localApp, "SapaWA")
	default:
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		base = filepath.Join(home, ".local", "share", "sapawa")
	}
	for _, sub := range []string{"data", "auth_session", "logs"} {
		if err := os.MkdirAll(filepath.Join(base, sub), 0o755); err != nil {
			return "", err
		}
	}
	a.dataDir = base
	return base, nil
}

func loadEnvFile(path string) map[string]string {
	out := map[string]string{}
	f, err := os.Open(path)
	if err != nil {
		return out
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		idx := strings.IndexByte(line, '=')
		if idx <= 0 {
			continue
		}
		k := strings.TrimSpace(line[:idx])
		v := strings.TrimSpace(line[idx+1:])
		v = strings.Trim(v, `"'`)
		out[k] = v
	}
	return out
}

func (a *App) ensureEnv(dataDir, appRoot string) map[string]string {
	envPath := filepath.Join(dataDir, ".env")
	if _, err := os.Stat(envPath); errors.Is(err, os.ErrNotExist) {
		examplePath := filepath.Join(appRoot, ".env.example")
		if b, err := os.ReadFile(examplePath); err == nil {
			_ = os.WriteFile(envPath, b, 0o600)
		} else {
			fallback := "PORT=8977\nADMIN_USERNAME=admin\nADMIN_PASSWORD=admin123!\nINSTITUTION_NAME=SapaWA Broadcast\n"
			_ = os.WriteFile(envPath, []byte(fallback), 0o600)
		}
	}
	vals := loadEnvFile(envPath)
	if vals["PORT"] != "" {
		a.port = vals["PORT"]
	}
	return vals
}

func findAppRootAndNode() (string, string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", "", err
	}
	exeDir := filepath.Dir(exe)

	rootCandidates := []string{
		filepath.Join(exeDir, "..", "Resources", "app"),
		filepath.Join(exeDir, "sidecar"),
		filepath.Join(exeDir, ".."),
		".",
	}
	var appRoot string
	for _, c := range rootCandidates {
		abs, _ := filepath.Abs(c)
		if _, err := os.Stat(filepath.Join(abs, "server", "index.js")); err == nil {
			appRoot = abs
			break
		}
	}
	if appRoot == "" {
		return "", "", errors.New("server/index.js tidak ditemukan")
	}

	nodeCandidates := []string{
		filepath.Join(appRoot, "node-bin"),
		filepath.Join(appRoot, "node.exe"),
		filepath.Join(exeDir, "node.exe"),
		"/opt/homebrew/bin/node",
		"/usr/local/bin/node",
	}
	for _, c := range nodeCandidates {
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return appRoot, c, nil
		}
	}
	if p, err := exec.LookPath("node"); err == nil {
		return appRoot, p, nil
	}
	return "", "", errors.New("runtime node tidak ditemukan")
}

func isHealthy(port string) bool {
	client := &http.Client{Timeout: 800 * time.Millisecond}
	resp, err := client.Get("http://127.0.0.1:" + port + "/api/health")
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func (a *App) startSidecar() {
	dataDir, err := a.resolveDataDir()
	if err != nil {
		a.ready <- err
		return
	}
	appRoot, nodeBin, err := findAppRootAndNode()
	if err != nil {
		a.ready <- err
		return
	}
	envVals := a.ensureEnv(dataDir, appRoot)

	if isHealthy(a.port) {
		a.ready <- nil
		return
	}

	logPath := filepath.Join(dataDir, "logs", "sapawa.log")
	logFile, _ := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)

	cmd := exec.Command(nodeBin, filepath.Join(appRoot, "server", "index.js"))
	cmd.Dir = appRoot
	env := append(os.Environ(),
		"SAPAWA_DATA_DIR="+dataDir,
		"PORT="+a.port,
	)
	for k, v := range envVals {
		env = append(env, k+"="+v)
	}
	cmd.Env = env
	if logFile != nil {
		cmd.Stdout = logFile
		cmd.Stderr = logFile
	}
	hideCmdWindow(cmd)

	if err := cmd.Start(); err != nil {
		a.ready <- fmt.Errorf("gagal jalankan node: %w", err)
		return
	}

	a.mu.Lock()
	a.cmd = cmd
	a.mu.Unlock()

	deadline := time.Now().Add(20 * time.Second)
	for time.Now().Before(deadline) {
		if isHealthy(a.port) {
			a.ready <- nil
			return
		}
		time.Sleep(250 * time.Millisecond)
	}
	a.ready <- errors.New("server tidak merespons di port " + a.port + " (cek logs/sapawa.log)")
}
