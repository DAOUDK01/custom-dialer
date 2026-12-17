import { ArgumentsHost, BadRequestException, NotFoundException } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { AllExceptionsFilter, type ApiErrorBody } from './all-exceptions.filter.js';

function setup() {
  const reply = vi.fn();
  const adapterHost = {
    httpAdapter: {
      reply,
      getRequestUrl: () => '/api/things',
      getRequestMethod: () => 'GET',
    },
  } as unknown as HttpAdapterHost;
  const host = {
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => ({}) }),
  } as unknown as ArgumentsHost;
  const filter = new AllExceptionsFilter(adapterHost);
  // Keep test output clean; the 500 path logs on purpose.
  vi.spyOn((filter as any).logger, 'error').mockImplementation(() => undefined);
  const body = () => reply.mock.calls[0][1] as ApiErrorBody;
  const status = () => reply.mock.calls[0][2] as number;
  return { filter, host, body, status };
}

describe('AllExceptionsFilter', () => {
  it('keeps the status and message of an HttpException', () => {
    const { filter, host, body, status } = setup();
    filter.catch(new NotFoundException('Lead not found'), host);
    expect(status()).toBe(404);
    expect(body()).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      message: 'Lead not found',
      path: '/api/things',
    });
    expect(typeof body().timestamp).toBe('string');
  });

  it('passes validation message arrays through', () => {
    const { filter, host, body } = setup();
    filter.catch(new BadRequestException(['phone must be E.164']), host);
    expect(body().statusCode).toBe(400);
    expect(body().message).toEqual(['phone must be E.164']);
  });

  it('hides internals of unknown errors behind a generic 500', () => {
    const { filter, host, body, status } = setup();
    filter.catch(new Error('password=hunter2 leaked in driver error'), host);
    expect(status()).toBe(500);
    expect(body().message).toBe('An unexpected error occurred');
    expect(JSON.stringify(body())).not.toContain('hunter2');
  });
});
