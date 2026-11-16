import { createServer, type Server } from 'node:net';
import type { AddressInfo } from 'node:net';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation';
import { SmtpMailTransport } from './mail-transport';

/**
 * What a mail server was told. A real mail server is not needed to see that `SmtpMailTransport`
 * is wired to the host, port and sender in the settings and that a message arrives whole: this is
 * a minimal SMTP server, just enough of the conversation for one message, listening on a port of
 * its own. (The development Mailpit is the author's inbox, and tests must not write to it.)
 */
interface Received {
  sender: string[];
  recipients: string[];
  data: string[];
}

function startSmtpServer(): Promise<{
  server: Server;
  port: number;
  received: Received;
}> {
  const received: Received = { sender: [], recipients: [], data: [] };
  const server = createServer((socket) => {
    let buffer = '';
    let inData = false;
    socket.write('220 test ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let end: number;
      while ((end = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            socket.write('250 queued\r\n');
          } else {
            received.data.push(line);
          }
          continue;
        }
        const command = line.toUpperCase();
        if (command.startsWith('MAIL FROM')) received.sender.push(line);
        if (command.startsWith('RCPT TO')) received.recipients.push(line);
        if (command === 'DATA') {
          inData = true;
          socket.write('354 go ahead\r\n');
        } else if (command === 'QUIT') {
          socket.end('221 bye\r\n');
        } else {
          socket.write('250 ok\r\n');
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({
        server,
        port: (server.address() as AddressInfo).port,
        received,
      }),
    );
  });
}

function transportFor(port: number) {
  return new SmtpMailTransport(
    new ConfigService<EnvironmentVariables, true>({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: port,
      MAIL_FROM: 'FotoMpel <no-reply@fotompel.test>',
    }),
  );
}

describe('SmtpMailTransport', () => {
  let server: Server | undefined;

  afterEach(() => {
    server?.close();
    server = undefined;
  });

  it('delivers a message to the server in the settings, from the sender in the settings', async () => {
    const started = await startSmtpServer();
    server = started.server;

    await transportFor(started.port).send({
      to: 'budi@example.com',
      subject: 'Pesananmu FM-2026-0001 sudah kami terima',
      html: '<p>Halo Budi</p>',
      text: 'Halo Budi',
    });

    expect(started.received.sender.join()).toContain('no-reply@fotompel.test');
    expect(started.received.recipients.join()).toContain('budi@example.com');
    const data = started.received.data.join('\n');
    expect(data).toContain('Subject: Pesananmu FM-2026-0001 sudah kami terima');
    expect(data).toContain('Halo Budi');
    expect(data).toContain('<p>Halo Budi</p>');
    expect(data).toContain('multipart/alternative');
  });

  it('fails, rather than pretending, when nothing is listening: the outbox then retries', async () => {
    const started = await startSmtpServer();
    const port = started.port;
    await new Promise((resolve) => started.server.close(resolve));

    await expect(
      transportFor(port).send({
        to: 'budi@example.com',
        subject: 'x',
        html: '<p>x</p>',
        text: 'x',
      }),
    ).rejects.toThrow();
  });
});
