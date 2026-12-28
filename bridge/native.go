// Native messaging relay. Only reads framed messages, never opens a browser or submits forms.
package main

import (
	"encoding/binary"
	"encoding/json"
	"io"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

var origin string

type Endpoint struct{ Address, Secret string }

func connect(dir string) (io.ReadWriteCloser, string) {
	var e Endpoint
	b, err := os.ReadFile(filepath.Join(dir, "endpoint.json"))
	if err != nil || len(b) > 1024 || json.Unmarshal(b, &e) != nil || len(e.Secret) != 64 {
		return nil, ""
	}
	if runtime.GOOS == "windows" {
		if !strings.HasPrefix(e.Address, `\\.\pipe\4pda-editor-`) {
			return nil, ""
		}
		f, err := os.OpenFile(e.Address, os.O_RDWR, 0)
		if err == nil {
			return f, e.Secret
		}
	} else if strings.HasPrefix(e.Address, "/tmp/4pda-editor-") {
		c, err := net.DialTimeout("unix", e.Address, 2*time.Second)
		if err == nil {
			return c, e.Secret
		}
	}
	return nil, ""
}
func main() {
	if len(os.Args) < 2 || os.Args[1] != origin || origin == "" {
		return
	}
	exe, err := os.Executable()
	if err != nil {
		return
	}
	dir := filepath.Dir(exe)
	var size uint32
	if binary.Read(os.Stdin, binary.LittleEndian, &size) != nil || size < 2 || size > 2500000 {
		return
	}
	data := make([]byte, size)
	if _, err = io.ReadFull(os.Stdin, data); err != nil {
		return
	}
	var init struct{ Listen bool }
	if json.Unmarshal(data, &init) != nil {
		return
	}
	conn, secret := connect(dir)
	if conn == nil {
		return
	}
	defer conn.Close()
	if _, err = io.WriteString(conn, secret); err != nil {
		return
	}
	if binary.Write(conn, binary.LittleEndian, size) != nil {
		return
	}
	if _, err = conn.Write(data); err != nil {
		return
	}
	if init.Listen {
		go func() { io.Copy(conn, os.Stdin); conn.Close(); os.Exit(0) }()
	}
	io.Copy(os.Stdout, conn)
}
